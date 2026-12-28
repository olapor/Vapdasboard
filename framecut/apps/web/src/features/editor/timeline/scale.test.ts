import { expect, it } from 'vitest';
import { FLICKS_PER_SECOND as S, frameDuration } from '@framecut/core';
import { rulerStep, snapDelta, toFlicks, toPixels } from './scale';

const RATE = { num: 25, den: 1 };

it('elige marcas con sitio para la etiqueta, de fotogramas a horas', () => {
  expect(rulerStep(1000, RATE)).toBe(5 * frameDuration(RATE));
  expect(rulerStep(60, RATE)).toBe(2 * S);
  expect(rulerStep(1, RATE)).toBe(120 * S);
  expect(rulerStep(0.001, RATE)).toBe(3600 * S);
});

it('el imán elige el punto más cercano a cualquiera de los bordes', () => {
  // Clip de 10 a 20 que se mueve +4: su final (24) queda más cerca de 25 que su inicio (14) de 12.
  expect(snapDelta(4, [10, 20], [12, 25], 3)).toBe(5);
  expect(snapDelta(4, [10, 20], [40], 3)).toBe(4);
});

it('píxeles y tiempo son inversos', () => {
  expect(toPixels(toFlicks(123, 60), 60)).toBeCloseTo(123, 5);
});
