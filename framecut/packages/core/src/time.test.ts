import { describe, expect, it } from 'vitest';
import {
  FLICKS_PER_SECOND,
  FRAME_RATES,
  flicksToFrames,
  frameDuration,
  frameRateKey,
  framesToFlicks,
  parseFrameRateKey,
} from './time';

describe.each(FRAME_RATES)('$num/$den fps', (rate) => {
  it('la duración de un fotograma es un entero exacto', () => {
    expect(Number.isInteger(frameDuration(rate))).toBe(true);
    expect(frameDuration(rate) * rate.num).toBe(FLICKS_PER_SECOND * rate.den);
  });

  it('no acumula error tras 24 horas de fotogramas', () => {
    const frames = Math.floor((86_400 * rate.num) / rate.den);
    const flicks = framesToFlicks(frames, rate);
    expect(Number.isSafeInteger(flicks)).toBe(true);
    expect(flicksToFrames(flicks, rate)).toBe(frames);
    expect(flicksToFrames(flicks - 1, rate)).toBe(frames - 1);
  });

  it('se recupera desde su clave', () => {
    expect(parseFrameRateKey(frameRateKey(rate))).toEqual(rate);
  });
});

it('representa exactamente una muestra de audio a 44,1 y 48 kHz', () => {
  expect(FLICKS_PER_SECOND % 44100).toBe(0);
  expect(FLICKS_PER_SECOND % 48000).toBe(0);
});

it('rechaza claves de frecuencia desconocidas', () => {
  expect(parseFrameRateKey('29.97')).toBeUndefined();
});
