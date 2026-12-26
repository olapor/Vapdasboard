import { z } from 'zod';
import type { TransitionType } from '../frame/graph';
import { frameDuration } from '../time';
import type { FrameRate } from '../time';
import { clipEnd } from './clip';
import type { Clip } from './clip';
import type { Track, TrackKind } from './schema';

export const transitionTypeSchema = z.enum([
  'dissolve',
  'dip-to-black',
  'dip-to-white',
  'wipe-left',
  'wipe-right',
  'wipe-up',
  'wipe-down',
  'slide-left',
  'slide-right',
  'slide-up',
  'slide-down',
  'cover-left',
  'cover-right',
  'cover-up',
  'cover-down',
  'zoom',
  'circle',
  'clock',
]) satisfies z.ZodType<TransitionType>;

/** Une el final de un clip con el principio del siguiente. Una por corte. */
export const transitionSchema = z.strictObject({
  from: z.string().min(1),
  to: z.string().min(1),
  type: transitionTypeSchema,
  duration: z.int().positive(),
});
export type Transition = z.infer<typeof transitionSchema>;

/** Con uno solo no llegaría a verse mezcla alguna. */
const MIN_FRAMES = 2;
export const minTransition = (rate: FrameRate) => MIN_FRAMES * frameDuration(rate);

/**
 * La transición ocupa medio tramo a cada lado del corte. Limitándola al clip más corto, dos
 * transiciones seguidas nunca se solapan, sin que una tenga que saber de la otra.
 */
export const maxTransition = (from: Clip, to: Clip) => Math.min(from.duration, to.duration);

/** En un corte de audio no hay imagen que barrer o deslizar: solo existe el fundido cruzado. */
export const transitionTypes = (track: TrackKind): readonly TransitionType[] =>
  track === 'audio' ? ['dissolve'] : transitionTypeSchema.options;

/** Tramo que ocupa, centrado en el corte. Si es impar, el fotograma sobrante va detrás. */
export function transitionWindow(cut: number, duration: number, rate: FrameRate) {
  const frame = frameDuration(rate);
  const start = cut - Math.floor(duration / frame / 2) * frame;
  return { start, end: start + duration };
}

/** Clips que se tocan, donde cabe una transición. */
export function contiguousPairs(track: Pick<Track, 'clips'>): { from: Clip; to: Clip }[] {
  return track.clips.flatMap((from, index) => {
    const to = track.clips[index + 1];
    return to && clipEnd(from) === to.start ? [{ from, to }] : [];
  });
}

/** Duración admisible más cercana, o `undefined` si entre esos clips no cabe ninguna. */
export function fitTransition(
  { from, to }: { from: Clip; to: Clip },
  duration: number,
  rate: FrameRate,
): number | undefined {
  const frame = frameDuration(rate);
  const min = minTransition(rate);
  const max = Math.floor(maxTransition(from, to) / frame) * frame;
  if (max < min) return undefined;
  return Math.min(max, Math.max(min, Math.round(duration / frame) * frame));
}
