import { describe, expect, it } from 'vitest';
import type { Asset } from '../project/asset';
import { clipEnd } from '../project/clip';
import { parseProjectDocument } from '../project/parse';
import { clipOf, media, projectWith, run, S, text, trackOf } from '../test-project';
import { undo } from './history';
import type { Command, EditState } from './history';

/** Aplica y comprueba lo que vale para cualquier comando: documento válido y reversible. */
function apply(state: EditState, command: Command): EditState {
  const next = run(state, command);
  expect(parseProjectDocument(next.document)).toMatchObject({ ok: true });
  if (next !== state) expect(undo(next).document).toEqual(state.document);
  return next;
}
const places = (state: EditState, id: string) =>
  trackOf(state, id).clips.map((clip) => [clip.id, clip.start / S, clipEnd(clip) / S]);

describe('recortar hasta un punto y cerrar el hueco', () => {
  const state = projectWith({ V1: [media('a', 1, 4), media('b', 6, 1)] });

  it('por el principio', () => {
    const next = apply(state, {
      type: 'clips.trimRipple',
      payload: { clipId: 'a', edge: 'start', time: 2 * S },
    });
    expect(places(next, 'V1')).toEqual([
      ['a', 1, 4],
      ['b', 5, 6],
    ]);
    expect(clipOf(next, 'a')).toMatchObject({ sourceIn: S });
  });

  it('por el final', () => {
    const next = apply(state, {
      type: 'clips.trimRipple',
      payload: { clipId: 'a', edge: 'end', time: 3 * S },
    });
    expect(places(next, 'V1')).toEqual([
      ['a', 1, 3],
      ['b', 4, 5],
    ]);
  });
});

describe('quitar tramos', () => {
  const state = projectWith({ V1: [media('a', 0, 10), media('b', 10, 2)] });
  const remove = (ranges: [number, number][], newIds = ['n1', 'n2', 'n3']) =>
    apply(state, {
      type: 'clips.removeRanges',
      payload: {
        clipId: 'a',
        ranges: ranges.map(([start, end]) => ({ start: start * S, end: end * S })),
        newIds,
      },
    });

  it('junta lo que queda y adelanta lo siguiente', () => {
    const next = remove([
      [6, 7],
      [2, 4],
    ]);
    expect(places(next, 'V1')).toEqual([
      ['a', 0, 2],
      ['n1', 2, 4],
      ['n2', 4, 7],
      ['b', 7, 9],
    ]);
    expect(clipOf(next, 'n1')).toMatchObject({ sourceIn: 4 * S, sourceOut: 6 * S });
    expect(clipOf(next, 'n2')).toMatchObject({ sourceIn: 7 * S, sourceOut: 10 * S });
  });

  it('en los extremos conserva el identificador', () => {
    expect(
      places(
        remove([
          [0, 3],
          [9, 20],
        ]),
        'V1',
      ),
    ).toEqual([
      ['a', 0, 6],
      ['b', 6, 8],
    ]);
  });

  it('no deja el clip vacío ni inventa identificadores', () => {
    expect(remove([[0, 10]])).toBe(state);
    expect(remove([[2, 4]], [])).toBe(state);
  });
});

describe('separar el sonido', () => {
  const state = projectWith({
    V1: [media('v', 1, 3, { audio: { volume: 0.5, fadeIn: S, fadeOut: 0 } })],
    A1: [media('musica', 0, 2, { assetId: 'audio' })],
  });

  it('lo coloca debajo y silencia el vídeo', () => {
    const next = apply(state, {
      type: 'clips.detachAudio',
      payload: { clipId: 'v', trackId: 'A1', newId: 'sonido' },
    });
    expect(places(next, 'A1')).toEqual([
      ['musica', 0, 1],
      ['sonido', 1, 4],
    ]);
    expect(clipOf(next, 'sonido')).toMatchObject({ audio: { volume: 0.5, fadeIn: S } });
    expect(clipOf(next, 'v')).toMatchObject({ audio: { volume: 0, fadeIn: 0 } });

    // Ya es solo sonido: se mueve entre pistas de audio, pero no vuelve a la de vídeo.
    const move = (trackId: string): Command => ({
      type: 'clips.move',
      payload: { moves: [{ clipId: 'sonido', trackId, start: 5 * S }] },
    });
    expect(run(next, move('V1'))).toBe(next);
    expect(places(run(next, move('A1')), 'A1')[1]).toEqual(['sonido', 5, 8]);
  });

  it('un vídeo no cae en una pista de audio al arrastrarlo', () => {
    const payload = { moves: [{ clipId: 'v', trackId: 'A1', start: 0 }] };
    expect(run(state, { type: 'clips.move', payload })).toBe(state);
  });
});

it('cierra todos los huecos de una pista', () => {
  const state = projectWith({ V1: [media('a', 1, 1), media('b', 3, 1)] });
  const next = apply(state, { type: 'clips.closeGaps', payload: { trackId: 'V1' } });
  expect(places(next, 'V1')).toEqual([
    ['a', 0, 1],
    ['b', 1, 2],
  ]);
});

it('copia el aspecto, pero no el contenido', () => {
  const state = projectWith({ V1: [media('a', 0, 1)], T1: [text('t', 0, 1)] });
  const { transform, color, curves } = clipOf(state, 'a');
  const next = apply(state, {
    type: 'clips.applyLook',
    payload: {
      clipIds: ['a', 't'],
      look: {
        transform: { ...transform, scale: 2 },
        color: { ...color, contrast: 0.3 },
        curves,
        blend: 'screen',
        effects: [{ type: 'blur', amount: 0.2 }],
      },
    },
  });
  for (const id of ['a', 't']) {
    expect(clipOf(next, id)).toMatchObject({
      transform: { scale: 2 },
      color: { contrast: 0.3 },
      blend: 'screen',
      effects: [{ type: 'blur' }],
    });
  }
  expect(clipOf(next, 't')).toMatchObject({ text: { content: 't' } });
});

it('las pistas se renombran y cambian de orden', () => {
  const state = projectWith({});
  const next = apply(apply(state, { type: 'tracks.move', payload: { trackId: 'V1', offset: 1 } }), {
    type: 'tracks.update',
    payload: { trackId: 'V1', changes: { name: 'Cámara' } },
  });
  expect(next.document.tracks.map(({ name }) => name)).toEqual(['A1', 'T1', 'Cámara']);
  expect(run(next, { type: 'tracks.move', payload: { trackId: 'V1', offset: 1 } })).toBe(next);
});

describe('poner otro archivo en el sitio de un clip', () => {
  const replace = (state: EditState, assetId: string) =>
    apply(state, { type: 'clips.replaceMedia', payload: { clipId: 'a', assetId } });

  it('un vídeo donde había una imagen deja margen por delante', () => {
    const effects = [{ type: 'grain' as const, amount: 1 }];
    const state = projectWith({ V1: [media('a', 1, 4, { assetId: 'image', effects })] });
    expect(clipOf(replace(state, 'video'), 'a')).toMatchObject({
      assetId: 'video',
      start: S,
      duration: 4 * S,
      sourceIn: S / 2,
      sourceOut: 4.5 * S,
      effects,
    });
  });

  it('conserva el recorte y la velocidad, y lo adelanta si no cabe', () => {
    const state = projectWith({ V1: [media('a', 0, 2, { sourceIn: 3 * S, speed: 2 })] });
    const other = { ...state.document.assets.video, id: 'otro', duration: 5 * S };
    const ready = run(state, {
      type: 'assets.add',
      payload: { assets: [other as Asset] },
    });
    expect(clipOf(replace(ready, 'otro'), 'a')).toMatchObject({
      sourceIn: S,
      sourceOut: 5 * S,
      speed: 2,
      duration: 2 * S,
    });
  });

  it('la curva de velocidad va con el recorte, se encoge si no cabe y desaparece en una imagen', () => {
    const ramp = [
      { at: 3 * S, speed: 1 },
      { at: 5 * S, speed: 4 },
    ];
    const state = run(projectWith({ V1: [media('a', 0, 2, { sourceIn: 3 * S })] }), {
      type: 'clips.setSpeedRamp',
      payload: { clipId: 'a', ramp },
    });
    const original = state.document.assets.video;
    const other = (id: string, seconds: number) =>
      ({ ...original, id, duration: seconds * S }) as Asset;
    const ready = run(state, {
      type: 'assets.add',
      payload: { assets: [other('justo', 4), other('corto', 1)] },
    });
    const before = clipOf(ready, 'a');
    const fits = clipOf(replace(ready, 'justo'), 'a');
    expect(fits.duration).toBe(before.duration);
    expect(fits).toMatchObject({ speed: 1, ramp: [{ speed: 1 }, { speed: 4 }] });
    const short = clipOf(replace(ready, 'corto'), 'a');
    expect(short).toMatchObject({ sourceIn: 0, sourceOut: S });
    expect(short.duration).toBeLessThan(before.duration);
    expect(clipOf(replace(ready, 'image'), 'a')).not.toHaveProperty('ramp');
  });

  it('un original más corto acorta el clip', () => {
    const state = projectWith({ V1: [media('a', 0, 12, { assetId: 'image' })] });
    expect(clipOf(replace(state, 'video'), 'a')).toMatchObject({
      duration: 10 * S,
      sourceOut: 10 * S,
    });
  });

  it('no pone un audio en una pista de vídeo', () => {
    const state = projectWith({ V1: [media('a', 0, 1)] });
    expect(replace(state, 'audio')).toBe(state);
  });
});
