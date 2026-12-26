import { describe, expect, it } from 'vitest';
import type { Command, EditState } from '../commands/history';
import { evaluate } from '../frame/evaluate';
import type { FrameLayer } from '../frame/graph';
import { FRAME, media, projectWith, run, S, text, trackOf } from '../test-project';
import { parseProjectDocument } from './parse';

const set = (from: string, frames: number, type = 'dissolve' as const): Command => ({
  type: 'transitions.set',
  payload: { from, type, duration: frames * FRAME },
});
const split = (clipId: string, time: number): Command => ({
  type: 'clips.split',
  payload: { time, splits: [{ clipId, newId: `${clipId}2` }] },
});
const move = (moves: [string, string, number][]): Command => ({
  type: 'clips.move',
  payload: { moves: moves.map(([clipId, trackId, start]) => ({ clipId, trackId, start })) },
});

/** a[0-2] b[2-4] c[4-5], con material sobrante a ambos lados en todos menos en `a`. */
const base = () =>
  projectWith({
    V1: [
      media('a', 0, 2),
      media('b', 2, 2, { sourceIn: 3 * S }),
      media('c', 4, 1, { assetId: 'image' }),
    ],
  });
const list = (state: EditState, track = 'V1') =>
  trackOf(state, track).transitions.map((t) => `${t.from}-${t.to} ${t.duration / FRAME}`);

describe('crear y cambiar', () => {
  it('se limita al clip más corto y a un mínimo de dos fotogramas', () => {
    expect(list(run(base(), set('a', 20)))).toEqual(['a-b 20']);
    expect(list(run(base(), set('b', 999)))).toEqual(['b-c 25']);
    expect(list(run(base(), set('a', 1)))).toEqual(['a-b 2']);
    const changed = run(base(), set('a', 20), {
      type: 'transitions.set',
      payload: { from: 'a', type: 'slide-left', duration: 10 * FRAME },
    });
    expect(trackOf(changed, 'V1').transitions).toEqual([
      { from: 'a', to: 'b', type: 'slide-left', duration: 10 * FRAME },
    ]);
  });

  it('no se crea sin un clip pegado detrás, ni entre clips de un fotograma', () => {
    const state = run(base(), move([['b', 'V1', 2 * S + FRAME]]));
    expect(run(state, set('a', 10))).toBe(state);
    expect(run(state, set('c', 10))).toBe(state);
    const tiny = projectWith({ V1: [media('a', 0, 1 / 25), media('b', 1 / 25, 1)] });
    expect(run(tiny, set('a', 10))).toBe(tiny);
  });

  it('en audio solo hay fundido cruzado', () => {
    const audio = { assetId: 'audio' };
    const state = projectWith({ A1: [media('a', 0, 2, audio), media('b', 2, 2, audio)] });
    const wipe: Command = {
      type: 'transitions.set',
      payload: { from: 'a', type: 'wipe-left', duration: S },
    };
    expect(run(state, wipe)).toBe(state);
    expect(list(run(state, set('a', 10)), 'A1')).toEqual(['a-b 10']);
  });
});

describe('editar la timeline las deja válidas o las retira', () => {
  const both = () => run(base(), set('a', 20), set('b', 20));

  it.each<[string, Command, string[]]>([
    ['separar', move([['a', 'V1', 6 * S]]), ['b-c 20']],
    [
      'mover los tres',
      move([
        ['a', 'V1', S],
        ['b', 'V1', 3 * S],
        ['c', 'V1', 5 * S],
      ]),
      ['a-b 20', 'b-c 20'],
    ],
    [
      'eliminar cerrando el hueco',
      { type: 'clips.remove', payload: { clipIds: ['b'], ripple: true } },
      [],
    ],
    [
      'acortar el final',
      { type: 'clips.trim', payload: { clipId: 'a', edge: 'end', time: S } },
      ['b-c 20'],
    ],
    ['dividir: el final pasa a la segunda mitad', split('b', 3 * S), ['a-b 20', 'b2-c 20']],
    ['dividir dentro la acorta', split('b', 3 * S + 15 * FRAME), ['a-b 20', 'b2-c 10']],
    [
      'ralentizar empuja al siguiente',
      { type: 'clips.setSpeed', payload: { clipId: 'b', speed: 0.5 } },
      ['a-b 20', 'b-c 20'],
    ],
    [
      'acelerar abre un hueco',
      { type: 'clips.setSpeed', payload: { clipId: 'a', speed: 4 } },
      ['b-c 20'],
    ],
    ['quitar el recurso', { type: 'assets.remove', payload: { ids: ['image'] } }, ['a-b 20']],
  ])('%s', (_, command, expected) => {
    const state = run(both(), command);
    expect(list(state)).toEqual(expected);
    expect(parseProjectDocument(state.document).ok).toBe(true);
  });

  it('dos clips que cambian juntos de pista se la llevan', () => {
    const state = run(
      both(),
      { type: 'tracks.add', payload: { id: 'V2', kind: 'video' } },
      move([
        ['a', 'V2', 0],
        ['b', 'V2', 2 * S],
      ]),
    );
    expect(list(state)).toEqual([]);
    expect(list(state, 'V2')).toEqual(['a-b 20']);
  });

  it('un clip encima del corte la retira; partido en dos, conserva la de su final', () => {
    const insert = (start: number): Command => ({
      type: 'clips.add',
      payload: {
        items: [
          { trackId: 'V1', clip: media('n', 0, 0, { start, duration: 5 * FRAME, sourceOut: S }) },
        ],
      },
    });
    expect(list(run(both(), insert(2 * S - 2 * FRAME)))).toEqual(['b-c 20']);
    expect(list(run(both(), insert(3 * S)))).toEqual(['a-b 20', 'b~n-c 20']);
  });

  it('cambiar los fps la recoloca en la rejilla', () => {
    const state = run(both(), {
      type: 'project.updateSettings',
      payload: { frameRate: { num: 30, den: 1 } },
    });
    expect(trackOf(state, 'V1').transitions.map((t) => (t.duration / S) * 30)).toEqual([24, 24]);
  });
});

describe('lo que se ve', () => {
  const layerAt = (state: EditState, time: number): FrameLayer | undefined =>
    evaluate(state.document, time).layers[0];
  const times = (layer: FrameLayer | undefined) =>
    layer?.kind === 'transition'
      ? [layer.from, layer.to].map(({ source }) => 'time' in source && source.time)
      : [];

  it('ocupa medio tramo a cada lado, usando el material sobrante', () => {
    const state = run(base(), set('a', 20));
    expect(layerAt(state, 2 * S - 11 * FRAME)?.kind).toBe('clip');
    const first = layerAt(state, 2 * S - 10 * FRAME);
    expect(first).toMatchObject({ kind: 'transition', type: 'dissolve', progress: 0 });
    expect(times(first)).toEqual([2 * S - 10 * FRAME, 3 * S - 10 * FRAME]);
    const last = layerAt(state, 2 * S + 9 * FRAME);
    expect(last).toMatchObject({ kind: 'transition', progress: 0.95 });
    expect(times(last)).toEqual([2 * S + 9 * FRAME, 3 * S + 9 * FRAME]);
    expect(layerAt(state, 2 * S + 10 * FRAME)).toMatchObject({ kind: 'clip', clipId: 'b' });
  });

  it('sin material sobrante congela el último o el primer fotograma', () => {
    const state = run(
      projectWith({ V1: [media('a', 0, 2, { sourceIn: 8 * S }), media('b', 2, 2)] }),
      set('a', 20),
    );
    expect(times(layerAt(state, 2 * S - 10 * FRAME))).toEqual([10 * S - 10 * FRAME, 0]);
    expect(times(layerAt(state, 2 * S + 5 * FRAME))).toEqual([10 * S - 1, 5 * FRAME]);
  });

  it('también une dos textos', () => {
    const state = run(projectWith({ T1: [text('a', 0, 1), text('b', 1, 1)] }), set('a', 10));
    expect(layerAt(state, S)).toMatchObject({
      kind: 'transition',
      progress: 0.5,
      from: { source: { kind: 'text', text: { content: 'a' } } },
      to: { source: { kind: 'text', text: { content: 'b' } } },
    });
  });

  it('un documento con una transición imposible no es válido', () => {
    const { document } = run(base(), set('a', 20));
    const broken = (transitions: unknown[]) => ({
      ...document,
      tracks: document.tracks.map((t) => (t.id === 'V1' ? { ...t, transitions } : t)),
    });
    const [good] = trackOf(run(base(), set('a', 20)), 'V1').transitions;
    expect(parseProjectDocument(broken([good])).ok).toBe(true);
    for (const bad of [
      [good, good],
      [{ ...good, to: 'c' }],
      [{ ...good, from: 'c', to: 'a' }],
      [{ ...good, duration: 3 * S }],
    ]) {
      expect(parseProjectDocument(broken(bad)).ok).toBe(false);
    }
  });
});
