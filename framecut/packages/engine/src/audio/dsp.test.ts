import { describe, expect, it } from 'vitest';
import { gainReader, resample, toStereo } from './dsp';

const one = () => 1;

describe('resample', () => {
  it('a la misma frecuencia copia las muestras sin tocarlas', () => {
    const input = Float32Array.from({ length: 20 }, (_, i) => Math.sin(i * 7));
    const output = new Float32Array(10);
    resample(input, 4, 1, output, 0, 10, one);
    expect(output).toEqual(input.slice(4, 14));
  });

  it('por bloques da lo mismo que de una vez: no hay chasquidos entre ellos', () => {
    const step = (44100 / 48000) * 1.37;
    const input = Float32Array.from({ length: 4000 }, (_, i) => Math.sin(i / 9));
    const whole = new Float32Array(2000);
    resample(input, 10, step, whole, 0, 2000, one);
    const parts = new Float32Array(2000);
    for (let from = 0; from < 2000; from += 250) {
      resample(input, 10 + from * step, step, parts, from, 250, one);
    }
    whole.forEach((value, i) => expect(parts[i]).toBeCloseTo(value, 5));
    // Y sigue siendo la misma onda, más aguda.
    expect(whole[500]).toBeCloseTo(Math.sin((10 + 500 * step) / 9), 3);
  });

  it('suma sobre lo que hubiera y aplica el volumen', () => {
    const output = Float32Array.from([1, 1, 1]);
    resample(Float32Array.from([1, 1, 1, 1, 1, 1]), 1, 1, output, 1, 2, (i) => (i + 1) / 4);
    expect([...output]).toEqual([1, 1.25, 1.5]);
  });
});

it('gainReader interpola y mantiene los extremos', () => {
  const points = [
    { time: 10, value: 0 },
    { time: 20, value: 1 },
    { time: 20, value: 0.5 },
  ];
  const gain = gainReader(points);
  expect([0, 10, 15, 19.99, 20, 99].map(gain)).toEqual([
    0,
    0,
    0.5,
    expect.closeTo(0.999, 3),
    0.5,
    0.5,
  ]);
  expect(gain(15)).toBe(0.5); // También volviendo atrás: cada canal empieza de nuevo.
  expect(gainReader([])(5)).toBe(1);
});

it('toStereo reparte mono y 5.1', () => {
  const channel = (value: number) => Float32Array.from([value]);
  expect(toStereo([channel(0.5)])).toEqual({ left: channel(0.5), right: channel(0.5) });
  const surround = toStereo([0.1, 0.2, 1, 9, 0, 0].map(channel));
  expect(surround.left[0]).toBeCloseTo(0.1 + Math.SQRT1_2);
  expect(surround.right[0]).toBeCloseTo(0.2 + Math.SQRT1_2);
});
