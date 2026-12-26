import { describe, expect, it } from 'vitest';
import { createGifFrames, GIF_END, gifHeader } from './gif-encoder';
import type { GifFrame } from './gif-encoder';
import { encodeLzw } from './lzw';

/** Descompresor escrito a partir de la especificación, sin nada en común con el compresor. */
function decodeLzw(data: Uint8Array): { pixels: number[]; used: number } {
  const minimum = data[0] ?? 0;
  const bytes: number[] = [];
  let at = 1;
  for (let size = data[at++] ?? 0; size > 0; size = data[at++] ?? 0) {
    bytes.push(...data.subarray(at, at + size));
    at += size;
  }
  const clear = 1 << minimum;
  const start = Array.from({ length: clear + 2 }, (_, i) => (i < clear ? [i] : []));
  let table = [...start];
  let width = minimum + 1;
  let previous: number[] | undefined;
  const pixels: number[] = [];
  for (let position = 0; ; position += 0) {
    let code = 0;
    for (let bit = 0; bit < width; bit++, position++) {
      code |= (((bytes[position >> 3] ?? 0) >> (position & 7)) & 1) << bit;
    }
    if (position > bytes.length * 8) throw new Error('Se ha acabado sin código final');
    if (code === clear + 1) return { pixels, used: at };
    if (code === clear) {
      table = [...start];
      width = minimum + 1;
      previous = undefined;
      continue;
    }
    const entry: number[] | undefined =
      table[code] ??
      (previous && code === table.length ? [...previous, previous[0] ?? 0] : undefined);
    if (!entry) throw new Error(`Código imposible: ${code}`);
    pixels.push(...entry);
    if (previous && table.length < 4096) table.push([...previous, entry[0] ?? 0]);
    if (table.length === 1 << width && width < 12) width++;
    previous = entry;
  }
}

/** Aplica un fotograma sobre lo que ya se veía. */
function paint(screen: Uint8Array, width: number, frame: Uint8Array) {
  const word = (at: number) => (frame[at] ?? 0) | ((frame[at + 1] ?? 0) << 8);
  const transparent = frame[6];
  const [left, top, columns, rows] = [word(9), word(11), word(13), word(15)];
  const colors = 2 << ((frame[17] ?? 0) & 7);
  const table = frame.subarray(18, 18 + colors * 3);
  const { pixels, used } = decodeLzw(frame.subarray(18 + colors * 3));
  expect(18 + colors * 3 + used).toBe(frame.length);
  expect(pixels).toHaveLength(columns * rows);
  pixels.forEach((index, i) => {
    if (index === transparent) return;
    const at = ((top + Math.floor(i / columns)) * width + left + (i % columns)) * 4;
    screen.set(table.subarray(index * 3, index * 3 + 3), at);
  });
  return { left, top, columns, rows, delay: word(4) };
}

const picture = (width: number, height: number, color: (x: number, y: number) => number[]) => {
  const data = new Uint8Array(width * height * 4);
  for (let i = 0; i < width * height; i++) {
    data.set([...color(i % width, Math.floor(i / width)), 255], i * 4);
  }
  return data;
};
const written = (frame: GifFrame | undefined, delay = 4) => {
  if (!frame) throw new Error('No ha cambiado nada');
  return frame(delay);
};
const meanError = (a: Uint8Array, b: Uint8Array) => {
  let sum = 0;
  a.forEach((value, i) => (sum += i % 4 === 3 ? 0 : Math.abs(value - (b[i] ?? 0))));
  return sum / ((a.length / 4) * 3);
};

describe('LZW', () => {
  it.each([1, 2, 5, 8])('ida y vuelta con %i bits, repetitivo y al azar', (bits) => {
    let seed = 7;
    const random = () => (seed = (seed * 48271) % 2147483647) % (1 << bits);
    for (const length of [1, 2, 3, 254, 255, 256, 257, 5000, 70_000]) {
      for (const pixels of [
        Uint8Array.from({ length }, random),
        Uint8Array.from({ length }, (_, i) => (i >> 5) % (1 << bits)),
        new Uint8Array(length),
      ]) {
        const { pixels: decoded } = decodeLzw(encodeLzw(pixels, bits));
        // Uno a uno: comparar listas tan largas con toEqual tarda segundos.
        expect(decoded).toHaveLength(length);
        expect(decoded.findIndex((value, i) => value !== pixels[i])).toBe(-1);
      }
    }
  });
});

describe('fotogramas', () => {
  const [width, height] = [64, 48];

  it('pocos colores salen exactos', () => {
    const colors = [
      [255, 0, 0],
      [0, 255, 0],
      [12, 34, 56],
    ];
    const source = picture(width, height, (x) => colors[Math.floor(x / 8) % 3] ?? []);
    const screen = new Uint8Array(source.length).fill(255);
    paint(screen, width, written(createGifFrames(width, height)(source)));
    expect(screen).toEqual(source);
  });

  it('un degradado se parece al original aunque tenga más colores de los que caben', () => {
    const source = picture(width, height, (x, y) => [x * 4, y * 5, 255 - x * 2]);
    const screen = new Uint8Array(source.length).fill(255);
    paint(screen, width, written(createGifFrames(width, height)(source)));
    expect(meanError(screen, source)).toBeLessThan(7);
  });

  it('solo escribe lo que cambia, y nada si no cambia nada', () => {
    const frames = createGifFrames(width, height);
    const scene = (moved: number, noise = 0) =>
      picture(width, height, (x, y) =>
        x >= 10 + moved && x < 14 + moved && y >= 20 && y < 24
          ? [255, 255, 255]
          : [x * 2 + noise, 40, y * 2],
      );
    const screen = new Uint8Array(width * height * 4).fill(255);
    const whole = written(frames(scene(0)), 7);
    expect(paint(screen, width, whole)).toMatchObject({ columns: width, rows: height, delay: 7 });
    // El ruido de un vídeo no cuenta como cambio.
    expect(frames(scene(0, 3))).toBeUndefined();
    const part = written(frames(scene(5)), 7);
    expect(paint(screen, width, part)).toMatchObject({ left: 10, top: 20, columns: 9, rows: 4 });
    expect(part.length).toBeLessThan(whole.length / 4);
    expect(meanError(screen, scene(5))).toBeLessThan(4);
  });

  it('la cabecera y el final son los de la especificación', () => {
    const header = gifHeader(480, 270);
    expect(String.fromCharCode(...header.subarray(0, 6))).toBe('GIF89a');
    expect([...header.subarray(6, 10)]).toEqual([224, 1, 14, 1]);
    expect([...GIF_END]).toEqual([0x3b]);
  });
});
