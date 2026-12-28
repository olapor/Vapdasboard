import { describe, expect, it } from 'vitest';
import type { AudioReader } from './audio-reader';
import { createTimeStretch } from './time-stretch';

const RATE = 48000;

/** Lector de una señal calculada, que como el real solo sabe avanzar. */
function signal(value: (seconds: number) => number): AudioReader & { rewinds: () => number } {
  let reached = -Infinity;
  let rewinds = 0;
  return {
    sampleRate: RATE,
    read(from, to) {
      if (from < reached) rewinds++;
      reached = from;
      const data = Float32Array.from({ length: to - from }, (_, i) =>
        from + i < 0 ? 0 : value((from + i) / RATE),
      );
      return Promise.resolve({ left: data, right: data });
    },
    close: () => undefined,
    rewinds: () => rewinds,
  };
}

const tone = (frequency: number) => (seconds: number) =>
  0.5 * Math.sin(2 * Math.PI * frequency * seconds);

/** Frecuencia por cruces por cero y nivel medio. */
function measure(data: Float32Array) {
  let crossings = 0;
  let energy = 0;
  data.forEach((value, i) => {
    if (i > 0 && (data[i - 1] ?? 0) < 0 && value >= 0) crossings++;
    energy += value * value;
  });
  return { frequency: (crossings * RATE) / data.length, rms: Math.sqrt(energy / data.length) };
}

const at = (speed: number) => (seconds: number) => seconds * speed;

describe('createTimeStretch', () => {
  it.each([0.25, 0.5, 1.5, 2, 4])('a velocidad %s conserva el tono y el nivel', async (speed) => {
    const stretch = createTimeStretch(signal(tone(220)), at(speed));
    const { left } = await stretch.read(RATE, 2 * RATE);
    const { frequency, rms } = measure(left);
    expect(Math.abs(frequency - 220)).toBeLessThan(4);
    expect(rms).toBeCloseTo(0.5 * Math.SQRT1_2, 1);
  });

  it('cambia la duración: lo que ocurre en el segundo 2 se oye en el 1 al doble', async () => {
    const stretch = createTimeStretch(
      signal((seconds) => (seconds >= 2 ? tone(300)(seconds) : 0)),
      at(2),
    );
    const { left } = await stretch.read(0, 2 * RATE);
    const heard = left.findIndex((value) => Math.abs(value) > 0.05);
    expect(Math.abs(heard / RATE - 1)).toBeLessThan(0.03);
  });

  it('por bloques da lo mismo que de una vez, sin rebobinar el archivo', async () => {
    const voice = (seconds: number) =>
      tone(180)(seconds) * (1 + 0.5 * Math.sin(seconds * 9)) + 0.2 * tone(613)(seconds);
    const whole = await createTimeStretch(signal(voice), at(0.8)).read(0, RATE);
    const source = signal(voice);
    const stretch = createTimeStretch(source, at(0.8));
    const parts = new Float32Array(RATE);
    for (let from = 0; from < RATE; from += 1000) {
      parts.set((await stretch.read(from, from + 1000)).left, from);
    }
    let difference = 0;
    parts.forEach((value, i) => {
      difference = Math.max(difference, Math.abs(value - (whole.left[i] ?? 0)));
    });
    expect(difference).toBeLessThan(1e-6);
    expect(source.rewinds()).toBe(0);
  });

  it('con la velocidad cambiando conserva el tono y llega a tiempo', async () => {
    // De 1 a 4 veces: a los tres segundos va por el 7,5 del original.
    const accelerating = (seconds: number) => seconds + seconds ** 2 / 2;
    const { left } = await createTimeStretch(signal(tone(220)), accelerating).read(0, 3 * RATE);
    for (const second of [0, 1, 2]) {
      const { frequency } = measure(left.subarray(second * RATE, (second + 1) * RATE));
      expect(Math.abs(frequency - 220)).toBeLessThan(6);
    }
    const marked = createTimeStretch(
      signal((seconds) => (seconds >= 4 ? tone(300)(seconds) : 0)),
      accelerating,
    );
    const heard = (await marked.read(0, 3 * RATE)).left.findIndex(
      (value) => Math.abs(value) > 0.05,
    );
    expect(heard / RATE).toBeCloseTo(2, 1);
  });

  it('no deja saltos en la onda', async () => {
    const { left } = await createTimeStretch(signal(tone(200)), at(1.7)).read(RATE, 2 * RATE);
    const steepest = (2 * Math.PI * 200 * 0.5) / RATE;
    left.forEach((value, i) => {
      if (i > 0) expect(Math.abs(value - (left[i - 1] ?? 0))).toBeLessThan(steepest * 2);
    });
  });
});
