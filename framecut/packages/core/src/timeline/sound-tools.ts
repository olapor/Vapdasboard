import type { MediaClip } from '../project/clip';
import { clipEnd } from '../project/clip';
import type { Keyframe } from '../project/clip';
import { FLICKS_PER_SECOND } from '../time';
import { timelineTime } from './speed-ramp';

/** Nivel de sonido de un recurso: el pico de cada tramo, de 0 a 255. */
export interface Levels {
  peaks: Uint8Array;
  perSecond: number;
}

export interface TimeRange {
  start: number;
  end: number;
}

export interface SilenceOptions {
  /** Por debajo de este nivel, de 0 a 1, se considera silencio. */
  threshold: number;
  /** Los más cortos se dejan: son pausas naturales. En segundos. */
  minimum: number;
  /** Aire que se conserva a cada lado de lo que se oye. En segundos. */
  padding: number;
}

/** Silencios de un clip, en tiempos de la timeline. No cuentan su volumen ni sus fundidos. */
export function findSilences(
  clip: MediaClip,
  { peaks, perSecond }: Levels,
  { threshold, minimum, padding }: SilenceOptions,
): TimeRange[] {
  const step = FLICKS_PER_SECOND / perSecond;
  const toTimeline = (index: number) => timelineTime(clip, index * step);
  const first = Math.floor(clip.sourceIn / step);
  const last = Math.min(peaks.length, Math.ceil(clip.sourceOut / step));
  const end = clipEnd(clip);
  const pad = padding * FLICKS_PER_SECOND;
  const ranges: TimeRange[] = [];
  let from: number | undefined;
  for (let index = first; index <= last; index++) {
    const quiet = index < last && (peaks[index] ?? 0) / 255 < threshold;
    if (quiet) {
      from ??= index;
      continue;
    }
    if (from === undefined) continue;
    const start = Math.max(clip.start, toTimeline(from));
    const stop = Math.min(end, toTimeline(index));
    from = undefined;
    if (stop - start < minimum * FLICKS_PER_SECOND) continue;
    // En los extremos del clip no hay nada que proteger.
    const range = {
      start: start === clip.start ? start : Math.round(start + pad),
      end: stop === end ? stop : Math.round(stop - pad),
    };
    if (range.end > range.start) ranges.push(range);
  }
  return ranges;
}

/** Volumen con el que lo más alto del clip llega justo al máximo sin distorsionar. */
export function normalizedVolume(clip: MediaClip, { peaks, perSecond }: Levels, max: number) {
  const step = FLICKS_PER_SECOND / perSecond;
  const used = peaks.subarray(Math.floor(clip.sourceIn / step), Math.ceil(clip.sourceOut / step));
  const highest = used.reduce((top, value) => Math.max(top, value), 0) / 255;
  return highest === 0 ? undefined : Math.min(max, Math.round((0.95 / highest) * 100) / 100);
}

export interface DuckingOptions {
  /** Volumen de la música mientras alguien habla y cuando no. */
  low: number;
  high: number;
  /** Lo que tarda en bajar o subir, en segundos. */
  ramp: number;
}

/**
 * Curva de volumen de una música que baja mientras hay voz. `voice` son los tramos con voz, en tiempos
 * de la timeline y sin orden. El resultado es relativo al inicio de la música.
 */
export function duckingCurve(
  music: TimeRange,
  voice: readonly TimeRange[],
  { low, high, ramp }: DuckingOptions,
): Keyframe[] | undefined {
  const fade = Math.round(ramp * FLICKS_PER_SECOND);
  const spoken = mergeRanges(
    voice.filter((range) => range.end > music.start && range.start < music.end),
    // Entre dos frases no da tiempo a subir y volver a bajar.
    fade * 4,
  );
  if (spoken.length === 0) return undefined;
  const curve = new Map<number, number>();
  const put = (time: number, value: number) => curve.set(time - music.start, value);
  for (const { start, end } of spoken) {
    put(start - fade, high);
    put(start, low);
    put(end, low);
    put(end + fade, high);
  }
  return [...curve]
    .sort(([a], [b]) => a - b)
    .map(([time, value]) => ({ time, value, curve: 'smooth' }));
}

function mergeRanges(ranges: readonly TimeRange[], gap: number): TimeRange[] {
  const merged: TimeRange[] = [];
  for (const range of [...ranges].sort((a, b) => a.start - b.start)) {
    const last = merged.at(-1);
    if (last && range.start - last.end <= gap) last.end = Math.max(last.end, range.end);
    else merged.push({ ...range });
  }
  return merged;
}

/** Lo contrario de una lista ordenada de tramos, dentro de `whole`. */
export function invertRanges(whole: TimeRange, ranges: readonly TimeRange[]): TimeRange[] {
  const result: TimeRange[] = [];
  let position = whole.start;
  for (const { start, end } of ranges) {
    if (start > position) result.push({ start: position, end: start });
    position = Math.max(position, end);
  }
  if (position < whole.end) result.push({ start: position, end: whole.end });
  return result;
}
