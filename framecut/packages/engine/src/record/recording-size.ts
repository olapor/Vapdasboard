import type { Size } from '../render/geometry';

/** Más allá, muchos equipos no codifican en directo. */
const MAX_SIDE = 1920;

/** Tamaño al que se graba: con la misma proporción, sin ampliar y con lados pares, que exige H.264. */
export function recordingSize({ width, height }: Size): Size {
  const scale = Math.min(1, MAX_SIDE / Math.max(width, height));
  // El margen absorbe el error de la división: 1919,9999 son 1920.
  const even = (side: number) => Math.max(2, Math.floor((side * scale) / 2 + 1e-6) * 2);
  return { width: even(width), height: even(height) };
}
