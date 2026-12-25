import { describe, expect, it } from 'vitest';
import { sniffImageType } from './image-type';
import { PeakAccumulator } from './peaks';

const bytes = (...parts: (string | number)[]) =>
  Uint8Array.from(
    parts.flatMap((p) => (typeof p === 'number' ? [p] : [...p].map((c) => c.charCodeAt(0)))),
  );

it.each([
  ['image/png', bytes(0x89, 'PNG')],
  ['image/jpeg', bytes(0xff, 0xd8, 0xff, 0xe0)],
  ['image/webp', bytes('RIFF', 0, 0, 0, 0, 'WEBP')],
  ['image/heic', bytes(0, 0, 0, 24, 'ftypheic')],
  [undefined, bytes(0, 0, 0, 24, 'ftypisom')],
  [undefined, bytes('RIFF', 0, 0, 0, 0, 'WAVE')],
  [undefined, bytes()],
])('reconoce %s por su contenido', (type, head) => {
  expect(sniffImageType(head)).toBe(type);
});

describe('PeakAccumulator', () => {
  it('guarda el pico de cada tramo, venga en los bloques que venga', () => {
    const peaks = new PeakAccumulator(0.03);
    // 100 muestras por tramo de 10 ms.
    const samples = new Float32Array(300);
    samples[50] = 0.5;
    samples[150] = -1;
    peaks.add(samples.subarray(0, 120), 0, 10_000);
    peaks.add(samples.subarray(120), 0.012, 10_000);
    expect([...peaks.finish()]).toEqual([128, 255, 0]);
  });

  it('ignora audio fuera de la duración', () => {
    const peaks = new PeakAccumulator(0.01);
    peaks.add(new Float32Array([1, 1]), -0.02, 100);
    peaks.add(new Float32Array([1]), 5, 100);
    expect([...peaks.finish()]).toEqual([0]);
  });
});
