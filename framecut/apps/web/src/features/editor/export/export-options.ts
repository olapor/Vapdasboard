import { MAX_DIMENSION, MAX_VIDEO_BITRATE, MIN_VIDEO_BITRATE } from '@framecut/core';
import type { ExportSettings, FrameRate } from '@framecut/core';

export interface Size {
  width: number;
  height: number;
}

export const sizeKey = ({ width, height }: Size) => `${width}x${height}`;

/** Líneas habituales, medidas por el lado corto: valen igual en horizontal y en vertical. */
const SHORT_SIDES = [2160, 1440, 1080, 720, 540, 480, 360];

/**
 * Resoluciones con la misma proporción que el proyecto, de mayor a menor, con la suya entre ellas.
 * Se prefieren las que la conservan exacta: al redondear quedaría una línea de fondo en los bordes.
 */
export function sizeOptions({ width, height }: Size): Size[] {
  const short = Math.min(width, height);
  const scaled = SHORT_SIDES.map((side) => ({
    width: (width * side) / short,
    height: (height * side) / short,
  }));
  const isEven = (value: number) => Number.isInteger(value / 2);
  const exact = scaled.filter((size) => isEven(size.width) && isEven(size.height));
  const rounded = scaled.map((size) => ({ width: even(size.width), height: even(size.height) }));
  const options = [{ width, height }, ...(exact.length > 1 ? exact : rounded)].filter(
    (size) => Math.max(size.width, size.height) <= MAX_DIMENSION,
  );
  return [...new Map(options.map((size) => [sizeKey(size), size])).values()].sort(
    (a, b) => b.width * b.height - a.width * a.height,
  );
}

const even = (value: number) => Math.round(value / 2) * 2;

export const QUALITIES = ['high', 'balanced', 'light'] as const;
export type Quality = (typeof QUALITIES)[number];

const QUALITY_FACTOR: Record<Quality, number> = { high: 2, balanced: 1, light: 0.5 };
/** Referencia: 1080p a 30 fps con 8 Mb/s, lo que recomiendan las plataformas de vídeo. */
const REFERENCE = { bitrate: 8_000_000, pixels: 1920 * 1080, fps: 30 };

/**
 * Crece menos que los píxeles y que los fps: en una imagen mayor o más fluida, cada píxel cambia
 * menos respecto a sus vecinos. Al doble de fps le corresponde una vez y media.
 */
export function presetBitrate({ width, height }: Size, rate: FrameRate, quality: Quality): number {
  const size = ((width * height) / REFERENCE.pixels) ** 0.9;
  const speed = (rate.num / rate.den / REFERENCE.fps) ** Math.log2(1.5);
  const bitrate = REFERENCE.bitrate * size * speed * QUALITY_FACTOR[quality];
  return clampBitrate(Math.round(bitrate / 100_000) * 100_000);
}

export const clampBitrate = (bitrate: number) =>
  Math.min(MAX_VIDEO_BITRATE, Math.max(MIN_VIDEO_BITRATE, Math.round(bitrate)));

export const AUDIO_BITRATE: Record<Quality | 'custom', ExportSettings['audioBitrate']> = {
  high: 256_000,
  balanced: 192_000,
  light: 128_000,
  custom: 192_000,
};

/** Tamaño previsto. El real depende de la imagen: un plano quieto ocupa mucho menos. */
export function estimateBytes(
  { videoBitrate, audioBitrate }: Pick<ExportSettings, 'videoBitrate' | 'audioBitrate'>,
  seconds: number,
): number {
  return ((videoBitrate + audioBitrate) * seconds) / 8;
}

/** Lado largo de los tamaños de GIF, sin contar los que agrandarían el proyecto. */
const GIF_SIDES = [800, 640, 480, 320];
export const GIF_FPS = [20, 15, 10] as const;

/** De mayor a menor. Un proyecto diminuto se exporta a su tamaño. */
export function gifSizes({ width, height }: Size): Size[] {
  const long = Math.max(width, height);
  const sides = GIF_SIDES.filter((side) => side <= long);
  return (sides.length > 0 ? sides : [long]).map((side) => ({
    width: Math.max(16, Math.round((width * side) / long)),
    height: Math.max(16, Math.round((height * side) / long)),
  }));
}

/**
 * Orientativo y tirando a alto: los vídeos del proyecto de ejemplo, que son suaves, salen entre 0,12 y 0,2. Un
 * plano con mucho detalle en movimiento pesa más; uno quieto, muchísimo menos.
 */
const GIF_BYTES_PER_PIXEL = 0.3;
/** A partir de aquí, muchas redes y casi todos los correos lo rechazan. */
export const HEAVY_GIF_BYTES = 15_000_000;

export const estimateGifBytes = ({ width, height }: Size, frames: number) =>
  Math.round(width * height * frames * GIF_BYTES_PER_PIXEL);

/** Con acentos y emojis cada carácter ocupa varios bytes, y los sistemas admiten 255 en total. */
const MAX_NAME_BYTES = 200;
const RESERVED = /^(con|prn|aux|nul|com\d|lpt\d)$/i;

/** Nombre de archivo válido en cualquier sistema a partir del nombre del proyecto. */
export function exportFileName(projectName: string, extension = 'mp4'): string {
  const clean = projectName
    .normalize('NFC')
    // Controles, y marcas de dirección que harían leer otra extensión.
    .replaceAll(/[\p{Cc}\u200e\u200f\u202a-\u202e\u2066-\u2069]/gu, '')
    .replaceAll(/[/\\:*?"<>|]/g, ' ')
    .replaceAll(/\s+/g, ' ');
  const encoder = new TextEncoder();
  let name = '';
  let bytes = 0;
  for (const character of clean) {
    bytes += encoder.encode(character).length;
    if (bytes > MAX_NAME_BYTES) break;
    name += character;
  }
  // Windows no admite puntos ni espacios al final, y lo que empieza por punto queda oculto.
  name = name.replace(/^[. ]+/, '').replace(/[. ]+$/, '');
  if (name === '') name = 'framecut';
  return `${RESERVED.test(name) ? `_${name}` : name}.${extension}`;
}
