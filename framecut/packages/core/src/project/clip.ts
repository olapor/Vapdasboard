import { z } from 'zod';

export const MIN_SPEED = 0.1;
export const MAX_SPEED = 10;

export const speedSchema = z.number().min(MIN_SPEED).max(MAX_SPEED);

/**
 * Tramo de un recurso colocado en una pista. Posición y duración son múltiplos exactos de un
 * fotograma del proyecto; `sourceIn` y `sourceOut` delimitan lo que se usa del original.
 */
export const clipSchema = z.strictObject({
  id: z.string().min(1),
  assetId: z.string().min(1),
  start: z.int().nonnegative(),
  duration: z.int().positive(),
  sourceIn: z.int().nonnegative(),
  sourceOut: z.int().positive(),
  speed: speedSchema,
});

export type Clip = z.infer<typeof clipSchema>;

export const clipEnd = (clip: Pick<Clip, 'start' | 'duration'>) => clip.start + clip.duration;
