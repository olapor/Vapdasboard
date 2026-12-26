import { encodeLzw } from './lzw';
import { createPaletteBuilder } from './palette';

/** Uno se reserva para «igual que antes». */
const MAX_COLORS = 255;
/**
 * Diferencia por canal que se da por quieta. Es ruido de la compresión del vídeo: volver a escribirlo
 * triplicaría el peso sin que se note.
 */
const STILL = 6;
/** Amplitud del tramado que disimula que solo hay 255 colores. */
const DITHER = 14;
/** Trama fija de 8 × 8. Al no moverse entre fotogramas no parpadea, y se comprime mejor que otras. */
const BAYER = Array.from({ length: 64 }, (_, index) => {
  let value = 0;
  for (let bit = 0; bit < 3; bit++) {
    const x = (index >> bit) & 1;
    const y = (index >> (bit + 3)) & 1;
    value |= ((x ^ y) << (5 - 2 * bit)) | (y << (4 - 2 * bit));
  }
  return ((value + 0.5) / 64 - 0.5) * DITHER;
});

const text = (value: string) => Array.from(value, (character) => character.charCodeAt(0));
const word = (value: number) => [value & 255, value >> 8];
const clamp = (value: number) => (value < 0 ? 0 : value > 255 ? 255 : value);

/** Cabecera: tamaño, sin paleta común, y repetición sin fin. */
export function gifHeader(width: number, height: number): Uint8Array<ArrayBuffer> {
  return Uint8Array.from([
    ...text('GIF89a'),
    ...word(width),
    ...word(height),
    ...[0x70, 0, 0],
    ...[0x21, 0xff, 11],
    ...text('NETSCAPE2.0'),
    ...[3, 1, 0, 0, 0],
  ]);
}

export const GIF_END = Uint8Array.of(0x3b);

/** Lo que se dibuja encima del fotograma anterior. Aún no se sabe cuánto tiempo estará a la vista. */
export type GifFrame = (centiseconds: number) => Uint8Array<ArrayBuffer>;

/**
 * Convierte imágenes RGBA en fotogramas de GIF. De cada una escribe solo el rectángulo que ha cambiado, con
 * su propia paleta, y dentro de él deja transparente lo que sigue igual.
 */
export function createGifFrames(width: number, height: number) {
  /** Cómo era cada píxel la última vez que se escribió. Compararlo con el anterior acumularía error. */
  const written = new Uint8ClampedArray(width * height * 4);
  const palette = createPaletteBuilder();
  let first = true;

  const isStill = (rgba: Uint8Array | Uint8ClampedArray, at: number) => {
    for (let channel = 0; channel < 3; channel++) {
      const change = (rgba[at + channel] ?? 0) - (written[at + channel] ?? 0);
      if (change > STILL || change < -STILL) return false;
    }
    return true;
  };

  /** `undefined` si no ha cambiado nada. */
  return (rgba: Uint8Array | Uint8ClampedArray): GifFrame | undefined => {
    const changed = new Uint8Array(width * height);
    let [left, top, right, bottom] = [width, height, -1, -1];
    for (let y = 0, pixel = 0; y < height; y++) {
      for (let x = 0; x < width; x++, pixel++) {
        const at = pixel * 4;
        if (!first && isStill(rgba, at)) continue;
        changed[pixel] = 1;
        palette.add(rgba[at] ?? 0, rgba[at + 1] ?? 0, rgba[at + 2] ?? 0);
        if (x < left) left = x;
        if (x > right) right = x;
        if (y < top) top = y;
        bottom = y;
      }
    }
    if (right < 0) return undefined;
    first = false;

    const { colors, size, nearest } = palette.build(MAX_COLORS);
    const transparent = size;
    const bits = Math.max(1, Math.ceil(Math.log2(size + 1)));
    const columns = right - left + 1;
    const rows = bottom - top + 1;
    const indexes = new Uint8Array(columns * rows);
    for (let y = 0, i = 0; y < rows; y++) {
      for (let x = 0; x < columns; x++, i++) {
        const pixel = (top + y) * width + left + x;
        if (!changed[pixel]) {
          indexes[i] = transparent;
          continue;
        }
        const at = pixel * 4;
        const shift = BAYER[(((top + y) & 7) << 3) | ((left + x) & 7)] ?? 0;
        const [r, g, b] = [rgba[at] ?? 0, rgba[at + 1] ?? 0, rgba[at + 2] ?? 0];
        written[at] = r;
        written[at + 1] = g;
        written[at + 2] = b;
        indexes[i] = nearest(clamp(r + shift), clamp(g + shift), clamp(b + shift));
      }
    }
    const table = new Uint8Array(3 << bits);
    table.set(colors);
    const image = encodeLzw(indexes, bits);
    return (centiseconds) => {
      const head = [
        // Lo anterior se queda debajo, y hay un color transparente.
        ...[0x21, 0xf9, 4, (1 << 2) | 1, ...word(centiseconds), transparent, 0],
        ...[0x2c, ...word(left), ...word(top), ...word(columns), ...word(rows), 0x80 | (bits - 1)],
      ];
      const bytes = new Uint8Array(head.length + table.length + image.length);
      bytes.set(head);
      bytes.set(table, head.length);
      bytes.set(image, head.length + table.length);
      return bytes;
    };
  };
}
