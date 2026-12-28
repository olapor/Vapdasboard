import type { AnimatableProperty, Clip, Curve, Keyframe, Keyframes } from './clip';

const EASING: Record<Curve, (progress: number) => number> = {
  linear: (progress) => progress,
  smooth: (progress) => progress * progress * (3 - 2 * progress),
};

/** Valor de una lista ordenada. Antes del primero y después del último se mantiene su valor. */
export function interpolate(keyframes: readonly Keyframe[], time: number): number | undefined {
  const next = keyframes.findIndex((keyframe) => keyframe.time > time);
  const to = keyframes[next];
  const from = next === -1 ? keyframes.at(-1) : keyframes[next - 1];
  if (!from || !to) return (from ?? to)?.value;
  const progress = EASING[from.curve]((time - from.time) / (to.time - from.time));
  return from.value + (to.value - from.value) * progress;
}

/** El texto no suena. */
export const hasProperty = (clip: Clip, property: AnimatableProperty) =>
  property !== 'volume' || clip.kind === 'media';

/** Valor sin animar. */
export function baseValue(clip: Clip, property: AnimatableProperty): number {
  if (property !== 'volume') return clip.transform[property];
  return clip.kind === 'media' ? clip.audio.volume : 0;
}

/** Valor en un instante de la timeline. */
export function valueAt(clip: Clip, property: AnimatableProperty, time: number): number {
  return (
    interpolate(clip.keyframes[property] ?? [], time - clip.start) ?? baseValue(clip, property)
  );
}

const PROPERTIES = ['x', 'y', 'scale', 'rotation', 'opacity', 'volume'] as const;

/** Mantiene los keyframes en su sitio cuando cambia el inicio o el ritmo del clip. */
export function mapKeyframes(keyframes: Keyframes, retime: (time: number) => number): Keyframes {
  const result: Keyframes = {};
  for (const property of PROPERTIES) {
    const list = keyframes[property];
    if (list) result[property] = list.map((item) => ({ ...item, time: retime(item.time) }));
  }
  return result;
}

/**
 * Posición del keyframe que se ve en el fotograma que empieza en `time`, relativo al clip. Tras
 * cambiar la velocidad o los fps pueden no caer en la rejilla; pertenecen al fotograma más cercano.
 */
export function keyframeIndexAt(
  keyframes: readonly Keyframe[] | undefined,
  time: number,
  frame: number,
): number {
  return (keyframes ?? []).findIndex((item) => Math.round(item.time / frame) * frame === time);
}

/** Instantes de la timeline con algún keyframe visible, ordenados y sin repetir. */
export function keyframeTimes(
  clip: Clip,
  frame: number,
  properties: readonly AnimatableProperty[] = PROPERTIES,
): number[] {
  const times = properties
    .flatMap((property) => clip.keyframes[property] ?? [])
    .map((item) => Math.round(item.time / frame) * frame)
    .filter((time) => time >= 0 && time < clip.duration);
  return [...new Set(times)].sort((a, b) => a - b).map((time) => clip.start + time);
}
