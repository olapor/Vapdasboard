import { describe, expect, it } from 'vitest';
import type { Command, EditState } from '../commands/history';
import { FRAME, media, projectWith, run, S, text } from '../test-project';
import { audioSegments } from './audio';
import type { AudioSegment } from './audio';

const fade = (edge: 'fadeIn' | 'fadeOut', duration: number, clipId = 'a'): Command => ({
  type: 'clips.setFade',
  payload: { clipId, edge, duration },
});
const volume = (value: number, time = 0): Command => ({
  type: 'clips.setProperties',
  payload: { clipId: 'a', time, values: { volume: value } },
});

/** Ganancia en un instante de la timeline, tal como la interpola quien reproduce. */
function gainAt(segment: AudioSegment | undefined, time: number): number {
  if (!segment) throw new Error('Falta el tramo');
  const relative = time - segment.start;
  const next = segment.gain.findIndex((point) => point.time > relative);
  const to = segment.gain[next];
  const from = segment.gain[next - 1] ?? segment.gain.at(-1);
  if (!from || !to) return (to ?? from)?.value ?? NaN;
  return from.value + ((to.value - from.value) * (relative - from.time)) / (to.time - from.time);
}

const segments = (state: EditState) => audioSegments(state.document);
const only = (state: EditState) => segments(state)[0];

describe('volumen y fundidos', () => {
  const base = () => projectWith({ V1: [media('a', 1, 4)] });

  it('sin tocar nada suena tal cual, con los puntos justos', () => {
    expect(only(base())).toEqual({
      clipId: 'a',
      assetId: 'video',
      start: S,
      duration: 4 * S,
      sourceIn: 0,
      speed: 1,
      keepPitch: true,
      gain: [
        { time: 0, value: 1 },
        { time: 4 * S, value: 1 },
      ],
    });
  });

  it('multiplica volumen y fundidos', () => {
    const state = run(base(), volume(2), fade('fadeIn', S), fade('fadeOut', 2 * S));
    expect(only(state)?.gain).toEqual([
      { time: 0, value: 0 },
      { time: S, value: 2 },
      { time: 2 * S, value: 2 },
      { time: 4 * S, value: 0 },
    ]);
  });

  it('un fundido se detiene donde empieza el otro', () => {
    const state = run(base(), fade('fadeIn', 3 * S), fade('fadeOut', 9 * S));
    expect(only(state)?.gain.map(({ value }) => value)).toEqual([0, 1, 0]);
  });

  it('al dividir, los bordes nuevos no se funden; al acortar, caben', () => {
    const state = run(base(), fade('fadeIn', 2 * S), fade('fadeOut', S));
    const split = run(state, {
      type: 'clips.split',
      payload: { time: 4 * S, splits: [{ clipId: 'a', newId: 'b' }] },
    });
    const [a, b] = segments(split);
    expect([gainAt(a, S), gainAt(a, 3 * S), gainAt(a, 4 * S)]).toEqual([0, 1, 1]);
    expect([gainAt(b, 4 * S), gainAt(b, 4.5 * S), gainAt(b, 5 * S)]).toEqual([1, 0.5, 0]);
    const short = run(state, {
      type: 'clips.trim',
      payload: { clipId: 'a', edge: 'end', time: 2 * S },
    });
    expect(only(short)?.gain.map(({ value }) => value)).toEqual([0, 1]);
  });

  it('aproxima los keyframes suavizados con rectas', () => {
    const state = run(
      base(),
      volume(0),
      { type: 'keyframes.add', payload: { clipId: 'a', property: 'volume', time: S } },
      volume(2, 3 * S),
      {
        type: 'keyframes.setCurve',
        payload: { clipId: 'a', property: 'volume', time: S, curve: 'smooth' },
      },
    );
    const segment = only(state);
    for (let u = 0; u <= 1; u += 0.05) {
      expect(gainAt(segment, S + u * 2 * S)).toBeCloseTo(2 * u * u * (3 - 2 * u), 1.9);
    }
    expect(segment?.gain.length).toBeLessThan(70);
  });

  it('el texto y las imágenes no suenan', () => {
    const state = projectWith({
      V1: [media('a', 0, 1, { assetId: 'image' })],
      T1: [text('t', 0, 1)],
    });
    expect(segments(state)).toEqual([]);
  });
});

describe('fundido cruzado', () => {
  const cross: Command = {
    type: 'transitions.set',
    payload: { from: 'a', type: 'dissolve', duration: 20 * FRAME },
  };

  it('los dos suenan a la vez y la potencia se mantiene', () => {
    const state = run(
      projectWith({ V1: [media('a', 0, 2), media('b', 2, 2, { sourceIn: 3 * S, speed: 0.5 })] }),
      cross,
    );
    const [a, b] = segments(state);
    expect(a).toMatchObject({ start: 0, duration: 2 * S + 10 * FRAME, sourceIn: 0 });
    expect(b).toMatchObject({
      start: 2 * S - 10 * FRAME,
      duration: 2 * S + 10 * FRAME,
      sourceIn: 3 * S - 5 * FRAME,
    });
    for (let frame = -10; frame <= 10; frame++) {
      const time = 2 * S + frame * FRAME;
      expect(gainAt(a, time) ** 2 + gainAt(b, time) ** 2).toBeCloseTo(1, 1.5);
    }
    expect([gainAt(a, 0), gainAt(b, 4 * S)]).toEqual([1, 1]);
    expect(gainAt(b, 2 * S - 10 * FRAME)).toBe(0);
    expect(gainAt(a, 2 * S + 10 * FRAME)).toBeCloseTo(0, 10);
  });

  it('en una división los dos lados son el mismo sonido: se mantiene la suma, no la potencia', () => {
    const state = run(
      projectWith({ V1: [media('a', 0, 4, { speed: 1.5 })] }),
      { type: 'clips.split', payload: { time: 2 * S, splits: [{ clipId: 'a', newId: 'b' }] } },
      cross,
    );
    const [a, b] = segments(state);
    for (let frame = -12; frame <= 12; frame++) {
      const time = 2 * S + frame * FRAME;
      const sum = (frame < 10 ? gainAt(a, time) : 0) + (frame >= -10 ? gainAt(b, time) : 0);
      expect(sum).toBeCloseTo(1, 10);
    }
  });

  it('sin material sobrante no pide lo que no hay y acaba en silencio, sin golpe', () => {
    const state = run(
      projectWith({ V1: [media('a', 0, 2, { sourceIn: 8 * S }), media('b', 2, 2)] }),
      cross,
    );
    const [a, b] = segments(state);
    expect(a).toMatchObject({ start: 0, duration: 2 * S });
    expect(b).toMatchObject({ start: 2 * S, duration: 2 * S, sourceIn: 0 });
    expect(gainAt(a, 2 * S)).toBeCloseTo(0, 10);
    expect(gainAt(b, 2 * S)).toBe(0);
  });
});
