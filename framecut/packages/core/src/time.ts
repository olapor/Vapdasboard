/**
 * Unidad de tiempo del proyecto. Un segundo son 705 600 000 flicks, cifra divisible exactamente por
 * la duración de un fotograma en todas las frecuencias admitidas y por la de una muestra de audio a
 * 44,1 y 48 kHz. Las posiciones y duraciones se guardan siempre como enteros en esta unidad.
 */
export const FLICKS_PER_SECOND = 705_600_000;

/** Convierte segundos de una API externa. Dentro del proyecto no se usan segundos. */
export function secondsToFlicks(seconds: number): number {
  return Math.round(seconds * FLICKS_PER_SECOND);
}

export function flicksToSeconds(flicks: number): number {
  return flicks / FLICKS_PER_SECOND;
}

export interface FrameRate {
  readonly num: number;
  readonly den: number;
}

export const FRAME_RATES = [
  { num: 24000, den: 1001 },
  { num: 24, den: 1 },
  { num: 25, den: 1 },
  { num: 30000, den: 1001 },
  { num: 30, den: 1 },
  { num: 50, den: 1 },
  { num: 60000, den: 1001 },
  { num: 60, den: 1 },
] as const satisfies readonly FrameRate[];

export function isSupportedFrameRate(rate: FrameRate): boolean {
  return FRAME_RATES.some((r) => r.num === rate.num && r.den === rate.den);
}

/** Duración exacta de un fotograma. Entera para todas las frecuencias de `FRAME_RATES`. */
export function frameDuration(rate: FrameRate): number {
  return (FLICKS_PER_SECOND / rate.num) * rate.den;
}

export function framesToFlicks(frames: number, rate: FrameRate): number {
  return frames * frameDuration(rate);
}

/** Fotograma visible en el instante dado (redondeo hacia abajo). */
export function flicksToFrames(flicks: number, rate: FrameRate): number {
  return Math.floor(flicks / frameDuration(rate));
}

/** Identificador estable, p. ej. `30000/1001`. Sirve como valor de formulario. */
export function frameRateKey(rate: FrameRate): string {
  return `${rate.num}/${rate.den}`;
}

export function parseFrameRateKey(key: string): FrameRate | undefined {
  return FRAME_RATES.find((r) => frameRateKey(r) === key);
}
