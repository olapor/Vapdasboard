import type { Asset } from '../project/asset';
import { clipEnd } from '../project/clip';
import type { Clip, ClipAudio, MediaClip } from '../project/clip';
import { mapKeyframes } from '../project/keyframes';
import { FLICKS_PER_SECOND } from '../time';
import type { FrameRate } from '../time';
import { distanceFrom, elapsedBetween, rampFrom, rampShape, sourceTime } from './speed-ramp';
import type { Pace } from './speed-ramp';
import { changeSpeed, splitTiming, trimEnd, trimStart } from './timing';
import type { ClipTiming } from './timing';

/** Un texto se comporta como una imagen: tiene posición y duración, pero no un original que agotar. */
const timingOf = (clip: Clip): ClipTiming =>
  clip.kind === 'media'
    ? clip
    : {
        start: clip.start,
        duration: clip.duration,
        sourceIn: 0,
        sourceOut: clip.duration,
        speed: 1,
      };

/** Si no caben los dos, se conserva el de entrada y se acorta el de salida. */
export function fitFades(audio: ClipAudio, duration: number): ClipAudio {
  const fadeIn = Math.min(audio.fadeIn, duration);
  const fadeOut = Math.min(audio.fadeOut, duration - fadeIn);
  return fadeIn === audio.fadeIn && fadeOut === audio.fadeOut
    ? audio
    : { ...audio, fadeIn, fadeOut };
}

/** Aplica un recorte. Los keyframes siguen en el mismo instante de la timeline. */
function withTiming(clip: Clip, timing: ClipTiming): Clip {
  const { start, duration, sourceIn, sourceOut, speed } = timing;
  const shift = clip.start - start;
  const keyframes =
    shift === 0 ? clip.keyframes : mapKeyframes(clip.keyframes, (time) => time + shift);
  return clip.kind === 'text'
    ? {
        ...clip,
        start,
        duration,
        keyframes,
        ...(clip.words && shift !== 0 && { words: clip.words.map((time) => time + shift) }),
      }
    : {
        ...clip,
        start,
        duration,
        sourceIn,
        sourceOut,
        speed,
        keyframes,
        audio: fitFades(clip.audio, duration),
      };
}

/** Lo que se deja por delante al poner un vídeo donde había una imagen: da margen a la transición. */
const LEAD_IN = FLICKS_PER_SECOND / 2;

/**
 * Tramo de otro recurso para el mismo hueco. Conserva el recorte si cabe en el nuevo; si no, lo
 * adelanta. Un original más corto que el hueco acorta el clip.
 */
export function replaceSource(
  clip: MediaClip,
  previous: Asset | undefined,
  asset: Asset,
  rate: FrameRate,
): MediaClip {
  const { start, duration } = clip;
  const { ramp, ...place } = { ...clip, assetId: asset.id };
  if (asset.kind === 'image') return { ...place, sourceIn: 0, sourceOut: duration, speed: 1 };
  const still = !previous || previous.kind === 'image';
  const speed = still ? 1 : clip.speed;
  const needed = still ? duration : sourceTime(clip, clipEnd(clip)) - clip.sourceIn;
  const spare = asset.duration - needed;
  if (spare >= 0) {
    const sourceIn = still
      ? Math.min(LEAD_IN, Math.floor(spare / 2))
      : Math.min(clip.sourceIn, spare);
    const shift = sourceIn - clip.sourceIn;
    return {
      ...place,
      speed,
      ...(ramp && { ramp: ramp.map((point) => ({ ...point, at: point.at + shift })) }),
      sourceIn,
      sourceOut: sourceIn + needed,
    };
  }
  const timing = { start, duration, sourceIn: 0, sourceOut: asset.duration, speed };
  // La curva conserva su forma, encogida a lo que hay.
  const shape = ramp && rampFrom({ sourceIn: 0, sourceOut: asset.duration }, rampShape(clip));
  const fitted = changeSpeed(timing, { speed, ...(shape && { ramp: shape }) }, rate);
  return { ...place, ...fitted, audio: fitFades(clip.audio, fitted.duration) };
}

interface TrimOptions {
  edge: 'start' | 'end';
  time: number;
  /** Hasta dónde puede crecer sin pisar a sus vecinos. */
  limits: { min: number; max: number };
  rate: FrameRate;
}

/** `asset` es `undefined` en un texto. */
export function trimClip(clip: Clip, asset: Asset | undefined, options: TrimOptions): Clip {
  const { edge, time, limits, rate } = options;
  const timing = timingOf(clip);
  return withTiming(
    clip,
    edge === 'start'
      ? trimStart(timing, asset, time, limits.min, rate)
      : trimEnd(timing, asset, time, limits.max, rate),
  );
}

/** Parte un clip en dos que juntos se ven igual que antes. Los bordes nuevos no heredan fundidos ni animación. */
export function splitClip(clip: Clip, time: number): [Clip, Clip] {
  const [first, second] = splitTiming(timingOf(clip), time);
  return [
    withTiming(withoutFade(clip, 'fadeOut'), first),
    withTiming(withoutFade(clip, 'fadeIn'), second),
  ];
}

function withoutFade(clip: Clip, fade: 'fadeIn' | 'fadeOut'): Clip {
  const edge = fade === 'fadeIn' ? 'in' : 'out';
  return clip.kind === 'text'
    ? { ...clip, animation: { ...clip.animation, [edge]: null } }
    : {
        ...clip,
        animation: { ...clip.animation, [edge]: null },
        audio: { ...clip.audio, [fade]: 0 },
      };
}

/** Los keyframes se estiran con el clip: siguen marcando el mismo momento del original. */
export function changeClipSpeed(clip: MediaClip, pace: Pace, rate: FrameRate): MediaClip {
  const timing = changeSpeed(clip, pace, rate);
  const { sourceIn } = clip;
  const changed = { ...clip, ...timing };
  if (!pace.ramp) delete changed.ramp;
  return {
    ...changed,
    keyframes: mapKeyframes(clip.keyframes, (time) =>
      Math.round(elapsedBetween(pace, sourceIn, sourceIn + distanceFrom(clip, sourceIn, time))),
    ),
    audio: fitFades(clip.audio, timing.duration),
  };
}

export const clipContains = (clip: Clip, time: number) =>
  clip.start <= time && clipEnd(clip) > time;
