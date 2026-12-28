import { flicksToFrames, framesToFlicks } from '../time';
import type { FrameRate } from '../time';

/** Fotogramas nominales por segundo: 30 para 29,97. */
const nominalRate = (rate: FrameRate) => Math.round(rate.num / rate.den);

/**
 * A 29,97 y 59,94 fps el código de tiempo salta números para no desviarse del reloj: cada minuto
 * omite los primeros 2 (o 4), salvo los minutos múltiplos de 10. No se pierde ningún fotograma.
 */
const droppedPerMinute = (rate: FrameRate) =>
  rate.den === 1001 && nominalRate(rate) % 30 === 0 ? nominalRate(rate) / 15 : 0;

const pad = (value: number) => String(value).padStart(2, '0');

/** `HH:MM:SS:FF`, o `HH:MM:SS;FF` cuando hay salto de números. */
export function formatTimecode(flicks: number, rate: FrameRate): string {
  const fps = nominalRate(rate);
  const drop = droppedPerMinute(rate);
  let frame = flicksToFrames(flicks, rate);
  if (drop > 0) {
    const perMinute = fps * 60 - drop;
    const perTenMinutes = perMinute * 10 + drop;
    const rest = frame % perTenMinutes;
    frame +=
      drop * 9 * Math.floor(frame / perTenMinutes) +
      (rest > drop ? drop * Math.floor((rest - drop) / perMinute) : 0);
  }
  const seconds = Math.floor(frame / fps);
  return (
    [Math.floor(seconds / 3600), Math.floor(seconds / 60) % 60, seconds % 60].map(pad).join(':') +
    (drop > 0 ? ';' : ':') +
    pad(frame % fps)
  );
}

/** Admite formas abreviadas: `12` son fotogramas, `3:12` segundos y fotogramas. */
export function parseTimecode(text: string, rate: FrameRate): number | undefined {
  const parts = text.trim().split(/[:;]/);
  if (parts.length > 4 || !parts.every((part) => /^\d+$/.test(part))) return undefined;
  const [frames = 0, seconds = 0, minutes = 0, hours = 0] = parts.reverse().map(Number);
  const fps = nominalRate(rate);
  const totalMinutes = hours * 60 + minutes;
  const drop = droppedPerMinute(rate);
  const skipped = drop * (totalMinutes - Math.floor(totalMinutes / 10));
  // Un número omitido no existe: vale por el primero que sí.
  const missing = seconds === 0 && totalMinutes % 10 !== 0;
  const valid = missing ? Math.max(drop, frames) : frames;
  const frame = (totalMinutes * 60 + seconds) * fps + valid - skipped;
  const flicks = framesToFlicks(frame, rate);
  return Number.isSafeInteger(flicks) ? Math.max(0, flicks) : undefined;
}
