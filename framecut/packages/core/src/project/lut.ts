import { z } from 'zod';

// Las tienen el navegador, los workers y Node, pero este paquete no carga los tipos de ninguno.
declare const btoa: (binary: string) => string;
declare const atob: (text: string) => string;

/** Con más puntos el proyecto pesaría demasiado y la diferencia no se ve: los mayores se reducen. */
export const MAX_LUT_SIZE = 33;
const MAX_FILE_SIZE = 65;
/** Por proyecto. */
export const MAX_LUTS = 12;
const MAX_DATA = Math.ceil((MAX_LUT_SIZE ** 3 * 3) / 3) * 4;

/** Tabla de color en tres dimensiones. */
export const lutSchema = z
  .strictObject({
    id: z.string().min(1),
    name: z.string().min(1).max(120),
    /** Puntos por lado. */
    size: z.int().min(2).max(MAX_LUT_SIZE),
    /** Rojo, verde y azul de cada punto, un byte por canal, en base64. El rojo es el que cambia más deprisa. */
    data: z.base64().max(MAX_DATA),
  })
  .refine(({ size, data }) => data.length === Math.ceil(size ** 3) * 4, 'Tabla incompleta');
export type Lut = z.infer<typeof lutSchema>;

/** La tabla que usa un clip y cuánto se nota, de 0 a 1. */
export const clipLutSchema = z.strictObject({
  id: z.string().min(1),
  amount: z.number().min(0).max(1),
});
export type ClipLut = z.infer<typeof clipLutSchema>;

export type CubeProblem = 'one-dimensional' | 'range' | 'invalid';

/** Lee un archivo `.cube`. Devuelve por qué no sirve, si no sirve. */
export function parseCube(text: string): Pick<Lut, 'size' | 'data'> | CubeProblem {
  let size = 0;
  const values: number[] = [];
  for (const raw of text.split(/\r?\n/)) {
    const line = raw.trim();
    if (line === '' || line.startsWith('#')) continue;
    const [key = '', ...rest] = line.split(/\s+/);
    if (key === 'LUT_1D_SIZE') return 'one-dimensional';
    if (key === 'LUT_3D_SIZE') {
      size = Number(rest[0]);
      if (!Number.isInteger(size) || size < 2 || size > MAX_FILE_SIZE) return 'invalid';
    } else if (key === 'DOMAIN_MIN' || key === 'DOMAIN_MAX') {
      const expected = key === 'DOMAIN_MIN' ? 0 : 1;
      if (rest.some((value) => Number(value) !== expected)) return 'range';
    } else if (/^[-+.\d]/.test(key)) {
      if (rest.length !== 2) return 'invalid';
      for (const value of [key, ...rest]) {
        const number = Number(value);
        if (!Number.isFinite(number)) return 'invalid';
        values.push(Math.min(1, Math.max(0, number)));
      }
      if (values.length > MAX_FILE_SIZE ** 3 * 3) return 'invalid';
    }
  }
  if (size === 0 || values.length !== size ** 3 * 3) return 'invalid';
  const side = Math.min(size, MAX_LUT_SIZE);
  const table = side === size ? values : resample(values, size, side);
  return { size: side, data: toBase64(Uint8Array.from(table, (value) => Math.round(value * 255))) };
}

/** Los puntos de una tabla más pequeña, mezclando los ocho que rodean a cada uno. */
function resample(values: readonly number[], from: number, to: number): number[] {
  const result: number[] = [];
  const places = Array.from({ length: to }, (_, index) => {
    const at = (index * (from - 1)) / (to - 1);
    const low = Math.min(from - 2, Math.floor(at));
    return { low, part: at - low };
  });
  for (const b of places) {
    for (const g of places) {
      for (const r of places) {
        for (let channel = 0; channel < 3; channel++) {
          let sum = 0;
          for (let corner = 0; corner < 8; corner++) {
            const [x, y, z] = [corner & 1, (corner >> 1) & 1, corner >> 2];
            const weight =
              (x ? r.part : 1 - r.part) * (y ? g.part : 1 - g.part) * (z ? b.part : 1 - b.part);
            const index = ((b.low + z) * from + g.low + y) * from + r.low + x;
            sum += weight * (values[index * 3 + channel] ?? 0);
          }
          result.push(sum);
        }
      }
    }
  }
  return result;
}

function toBase64(bytes: Uint8Array): string {
  let binary = '';
  for (let at = 0; at < bytes.length; at += 0x8000) {
    binary += String.fromCharCode(...bytes.subarray(at, at + 0x8000));
  }
  return btoa(binary);
}

export const lutBytes = ({ data }: Pick<Lut, 'data'>): Uint8Array =>
  Uint8Array.from(atob(data) as Iterable<string>, (character) => character.charCodeAt(0));
