import { expect, it } from 'vitest';
import { lutBytes, lutSchema, MAX_LUT_SIZE, parseCube } from './lut';

const cube = (size: number, color: (r: number, g: number, b: number) => number[], head = '') => {
  const lines: string[] = [];
  for (let b = 0; b < size; b++)
    for (let g = 0; g < size; g++)
      for (let r = 0; r < size; r++)
        lines.push(
          color(r / (size - 1), g / (size - 1), b / (size - 1))
            .map((value) => value.toFixed(6))
            .join(' '),
        );
  return `# Prueba\r\nTITLE "Mi LUT"\r\n${head}LUT_3D_SIZE ${size}\r\n\r\n${lines.join('\r\n')}\r\n`;
};

it('lee una tabla con el rojo como lo que cambia más deprisa', () => {
  const lut = parseCube(
    cube(2, (r, g, b) => [r, g, b], 'DOMAIN_MIN 0 0 0\nDOMAIN_MAX 1.0 1.0 1.0\n'),
  );
  if (typeof lut === 'string') throw new Error(lut);
  expect(lutSchema.safeParse({ ...lut, id: 'a', name: 'b' }).success).toBe(true);
  expect([...lutBytes(lut)].slice(0, 9)).toEqual([0, 0, 0, 255, 0, 0, 0, 255, 0]);
});

it('reduce las muy grandes sin cambiar los colores', () => {
  const lut = parseCube(cube(64, (r, g, b) => [1 - r, g * 0.5, b]));
  if (typeof lut === 'string') throw new Error(lut);
  expect(lut.size).toBe(MAX_LUT_SIZE);
  expect(lutSchema.safeParse({ ...lut, id: 'a', name: 'b' }).success).toBe(true);
  const bytes = lutBytes(lut);
  const middle = ((16 * 33 + 16) * 33 + 16) * 3;
  expect([...bytes.subarray(middle, middle + 3)]).toEqual([128, 64, 128]);
  expect([...bytes.subarray(-3)]).toEqual([0, 128, 255]);
});

it('explica por qué no sirve', () => {
  expect(parseCube('LUT_1D_SIZE 2\n0 0 0\n1 1 1')).toBe('one-dimensional');
  expect(parseCube(cube(2, () => [0, 0, 0], 'DOMAIN_MAX 2 2 2\n'))).toBe('range');
  expect(parseCube('LUT_3D_SIZE 2\n0 0 0')).toBe('invalid');
  expect(parseCube('LUT_3D_SIZE 9999\n')).toBe('invalid');
  expect(parseCube('hola')).toBe('invalid');
});
