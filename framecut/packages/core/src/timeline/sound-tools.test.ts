import { describe, expect, it } from 'vitest';
import { media, S } from '../test-project';
import { duckingCurve, findSilences, invertRanges, normalizedVolume } from './sound-tools';

/** Diez valores por segundo: `#` suena y `.` no. */
const levels = (drawing: string, level = 200) => ({
  peaks: Uint8Array.from(drawing, (char) => (char === '#' ? level : 2)),
  perSecond: 10,
});
const seconds = (ranges: { start: number; end: number }[]) =>
  ranges.map(({ start, end }) => [start / S, end / S]);
const options = { threshold: 0.05, minimum: 0.5, padding: 0.1 };

describe('silencios', () => {
  const sound = levels('##########..........##..##..........'); // Voz, 1 s, voz con pausa, 1 s.

  it('encuentra los largos, deja aire y respeta las pausas cortas', () => {
    expect(seconds(findSilences(media('a', 0, 3.6), sound, options))).toEqual([
      [1.1, 1.9],
      [2.7, 3.6],
    ]);
  });

  it('cuenta el recorte, la posición y la velocidad del clip', () => {
    const clip = media('a', 10, 1, { sourceIn: S, sourceOut: 3 * S, speed: 2 });
    expect(seconds(findSilences(clip, sound, options))).toEqual([[10, 10.4]]);
  });
});

it('normaliza solo con lo que se usa del original y sin pasar del máximo', () => {
  const sound = { peaks: Uint8Array.from([255, 51, 51, 0]), perSecond: 1 };
  expect(normalizedVolume(media('a', 0, 2, { sourceIn: S }), sound, 10)).toBe(4.75);
  expect(normalizedVolume(media('a', 0, 2, { sourceIn: S }), sound, 2)).toBe(2);
  expect(normalizedVolume(media('a', 0, 1, { sourceIn: 3 * S }), sound, 2)).toBeUndefined();
});

describe('bajar la música cuando hay voz', () => {
  const music = { start: 10 * S, end: 30 * S };
  const range = (start: number, end: number) => ({ start: start * S, end: end * S });
  const curve = (...voice: ReturnType<typeof range>[]) =>
    duckingCurve(music, voice, { low: 0.2, high: 1, ramp: 0.25 })?.map(({ time, value }) => [
      time / S,
      value,
    ]);

  it('baja antes de la voz y sube después, sin subir entre dos frases seguidas', () => {
    expect(curve(range(14, 15), range(12, 13.5))).toEqual([
      [1.75, 1],
      [2, 0.2],
      [5, 0.2],
      [5.25, 1],
    ]);
  });

  it('sin voz durante la música, no cambia nada', () => {
    expect(curve(range(0, 5), range(40, 41))).toBeUndefined();
  });
});

it('invierte tramos', () => {
  const whole = { start: 0, end: 10 };
  expect(
    invertRanges(whole, [
      { start: 0, end: 2 },
      { start: 5, end: 6 },
    ]),
  ).toEqual([
    { start: 2, end: 5 },
    { start: 6, end: 10 },
  ]);
});
