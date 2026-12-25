import { describe, expect, it } from 'vitest';
import { IDENTITY_TRANSFORM } from '@framecut/core';
import { contain, effectSize, layerMatrix, orientationMatrix } from './geometry';
import type { Matrix } from './geometry';
import { breakLines } from './text-layout';

const HD = { width: 1920, height: 1080 };

const apply = (m: Matrix, x: number, y: number) =>
  [0, 1].map((row) => {
    const value = (m[row] ?? 0) * x + (m[row + 3] ?? 0) * y + (m[row + 6] ?? 0);
    return Math.round(value * 1e6) / 1e6 + 0;
  });

/** De recorte (−1 a 1, hacia arriba) a píxeles de salida. */
const pixel = (m: Matrix, x: number, y: number) => {
  const [cx = 0, cy = 0] = apply(m, x, y);
  return [((cx + 1) / 2) * HD.width, ((1 - cy) / 2) * HD.height].map(Math.round);
};

describe('colocación', () => {
  it('encaja la imagen entera, centrada', () => {
    const size = contain({ width: 400, height: 300 }, HD);
    expect(size).toEqual({ width: 1440, height: 1080 });
    const matrix = layerMatrix(size, IDENTITY_TRANSFORM, HD);
    expect(pixel(matrix, 0, 0)).toEqual([240, 0]);
    expect(pixel(matrix, 1, 1)).toEqual([1680, 1080]);
  });

  it('desplaza en fracciones, escala desde el centro y gira como un reloj', () => {
    const matrix = layerMatrix(
      { width: 1000, height: 500 },
      { x: 0.1, y: -0.1, scale: 0.5, rotation: 90, opacity: 1 },
      HD,
    );
    const center = [960 + 192, 540 - 108] as const;
    expect(pixel(matrix, 0.5, 0.5)).toEqual([...center]);
    // La esquina superior izquierda pasa a ser la superior derecha.
    expect(pixel(matrix, 0, 0)).toEqual([center[0] + 125, center[1] - 250]);
    expect(pixel(matrix, 1, 0)).toEqual([center[0] + 125, center[1] + 250]);
  });

  it.each([
    [0, false, [0, 0]],
    [90, false, [0, 1]],
    [180, false, [1, 1]],
    [270, false, [1, 0]],
    [0, true, [1, 0]],
    [90, true, [0, 0]],
  ] as const)('deshace un giro de %i con volteo %s', (rotation, flip, corner) => {
    expect(apply(orientationMatrix(rotation, flip), 0, 0)).toEqual(corner);
  });

  it('limita la superficie de los efectos sin deformarla', () => {
    expect(effectSize({ width: 1000, height: 500 }, 0.5, 4000)).toEqual({
      width: 500,
      height: 250,
    });
    expect(effectSize({ width: 1000, height: 500 }, 10, 4000)).toEqual({
      width: 4000,
      height: 2000,
    });
  });
});

describe('breakLines', () => {
  const measure = (text: string) => text.length;
  it('parte por palabras y respeta los saltos escritos, incluidas las líneas vacías', () => {
    expect(breakLines('uno dos tres\n\ncuatro', 7, measure)).toEqual([
      'uno dos',
      'tres',
      '',
      'cuatro',
    ]);
  });
  it('una palabra que no cabe se parte, sin mezclarla con las demás', () => {
    expect(breakLines('a larguísima b', 5, measure)).toEqual(['a', 'largu', 'ísima', 'b']);
  });
});
