import { expect, it } from 'vitest';
import { createRemainingTime } from './remaining-time';

it('no dice nada hasta tener datos', () => {
  const remaining = createRemainingTime();
  expect(remaining(1, 300, 0)).toBeUndefined();
  expect(remaining(20, 300, 1000)).toBeUndefined();
  // 60 fotogramas en 2 s; faltan 240.
  expect(remaining(61, 301, 2000)).toBeCloseTo(8);
});

it('se adapta al ritmo reciente, no a la media desde el principio', () => {
  const remaining = createRemainingTime();
  let frames = 0;
  let left: number | undefined;
  // Un minuto a 30 fotogramas por segundo y después, a 5.
  for (let second = 0; second <= 60; second++) remaining((frames += 30), 10_000, second * 1000);
  for (let second = 61; second <= 80; second++) {
    left = remaining((frames += 5), 10_000, second * 1000);
  }
  expect(left).toBeCloseTo((10_000 - frames) / 5, -2);
});

it('parada, deja de prometer un tiempo', () => {
  const remaining = createRemainingTime();
  remaining(10, 100, 0);
  expect(remaining(10, 100, 5000)).toBeUndefined();
});
