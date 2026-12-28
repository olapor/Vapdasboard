import type { Picture as EncodedPicture } from './page';

export type Rgb = [number, number, number];

export interface Picture {
  width: number;
  height: number;
  data: Uint8Array;
}

export const decode = ({ width, height, base64 }: EncodedPicture): Picture => ({
  width,
  height,
  data: new Uint8Array(Buffer.from(base64, 'base64')),
});

/** Color en una posición dada como fracción del ancho y del alto. */
export function at({ width, height, data }: Picture, x: number, y: number): Rgb {
  const index = (Math.floor(y * height) * width + Math.floor(x * width)) * 4;
  return [data[index] ?? 0, data[index + 1] ?? 0, data[index + 2] ?? 0];
}
