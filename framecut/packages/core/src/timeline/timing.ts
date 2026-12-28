import type { Asset } from '../project/asset';
import type { MediaClip } from '../project/clip';
import { frameDuration } from '../time';
import type { FrameRate } from '../time';
import { elapsedBetween, sourceTime } from './speed-ramp';
import type { Pace } from './speed-ramp';

export type ClipTiming = Pick<
  MediaClip,
  'start' | 'duration' | 'sourceIn' | 'sourceOut' | 'speed' | 'ramp'
>;

const STILL_SECONDS = 5;

export function snapToFrame(time: number, rate: FrameRate): number {
  const frame = frameDuration(rate);
  return Math.round(time / frame) * frame;
}

/** Duración inicial de una imagen o un texto, que no tienen la suya. */
export const stillDuration = (rate: FrameRate) =>
  Math.round((STILL_SECONDS * rate.num) / rate.den) * frameDuration(rate);

/** Cuánto material hay. Una imagen, o un texto (sin recurso), pueden durar lo que haga falta. */
const sourceLength = (asset: Asset | undefined) =>
  !asset || asset.kind === 'image' ? Infinity : asset.duration;

/** Todo el recurso, a velocidad normal. Se redondea hacia abajo: no hay material de sobra. */
export function initialTiming(asset: Asset, start: number, rate: FrameRate): ClipTiming {
  const frame = frameDuration(rate);
  const available = asset.kind === 'image' ? stillDuration(rate) : asset.duration;
  const duration = Math.max(1, Math.floor(available / frame)) * frame;
  return { start, duration, sourceIn: 0, sourceOut: duration, speed: 1 };
}

/** Fotogramas enteros que caben. El margen, menor que un flick, absorbe el redondeo de las curvas. */
const wholeFrames = (time: number, frame: number) => Math.floor((time + 0.01) / frame) * frame;

const withDuration = (timing: ClipTiming, duration: number): ClipTiming => ({
  ...timing,
  duration,
  sourceOut: sourceTime(timing, timing.start + duration),
});

/**
 * Final del tramo de origen cuando el clip se ha alargado para encajar en la rejilla. Sin esto, el
 * tramo se quedaría corto y al dividir el clip una de las partes no tendría material.
 */
export function coverDuration(timing: ClipTiming, asset: Asset | undefined): number {
  const needed = withDuration(timing, timing.duration).sourceOut;
  return Math.max(timing.sourceOut, Math.min(needed, sourceLength(asset)));
}

/**
 * Mueve el inicio de un clip dejando fijo su final. `min` es el final del clip anterior: recortar
 * nunca invade a los vecinos.
 */
export function trimStart(
  timing: ClipTiming,
  asset: Asset | undefined,
  time: number,
  min: number,
  rate: FrameRate,
): ClipTiming {
  const frame = frameDuration(rate);
  const end = timing.start + timing.duration;
  const unlimited = sourceLength(asset) === Infinity;
  const unused = unlimited
    ? Infinity
    : wholeFrames(elapsedBetween(timing, 0, timing.sourceIn), frame);
  const earliest = Math.max(0, min, timing.start - unused);
  const start = Math.min(end - frame, Math.max(earliest, snapToFrame(time, rate)));
  if (unlimited) return withDuration({ ...timing, start }, end - start);
  const sourceIn = Math.max(0, sourceTime(timing, start));
  // Al final del original puede faltar material para el último fotograma: el tramo nunca queda vacío.
  return {
    ...timing,
    start,
    duration: end - start,
    sourceIn: Math.min(sourceIn, timing.sourceOut - 1),
  };
}

/** Mueve el final de un clip dejando fijo su inicio. `max` es el inicio del clip siguiente. */
export function trimEnd(
  timing: ClipTiming,
  asset: Asset | undefined,
  time: number,
  max: number,
  rate: FrameRate,
): ClipTiming {
  const frame = frameDuration(rate);
  const available =
    sourceLength(asset) === Infinity
      ? Infinity
      : wholeFrames(elapsedBetween(timing, timing.sourceIn, sourceLength(asset)), frame);
  const latest = Math.min(max, timing.start + available);
  const end = Math.max(timing.start + frame, Math.min(latest, snapToFrame(time, rate)));
  return withDuration(timing, end - timing.start);
}

/** Conserva el tramo de origen y ajusta la duración. */
export function changeSpeed(timing: ClipTiming, pace: Pace, rate: FrameRate): ClipTiming {
  const frame = frameDuration(rate);
  const used = elapsedBetween(pace, timing.sourceIn, timing.sourceOut);
  // Hacia abajo, para no pedir material más allá de `sourceOut`.
  const duration = Math.max(frame, wholeFrames(used, frame));
  const { start, sourceIn, sourceOut } = timing;
  return { start, sourceIn, sourceOut, ...pace, duration };
}

/** Parte un clip en dos contiguos. `time` debe caer dentro. */
export function splitTiming(timing: ClipTiming, time: number): [ClipTiming, ClipTiming] {
  const cut = Math.min(
    sourceTime(timing, time),
    // Ver `trimStart`.
    timing.sourceOut - 1,
  );
  return [
    { ...timing, duration: time - timing.start, sourceOut: cut },
    { ...timing, start: time, duration: timing.start + timing.duration - time, sourceIn: cut },
  ];
}
