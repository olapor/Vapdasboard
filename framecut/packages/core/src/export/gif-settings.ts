import { z } from 'zod';
import type { ProjectDocument } from '../project/schema';
import { FLICKS_PER_SECOND } from '../time';
import { projectDuration } from '../timeline/track';

/** Más largo, un GIF pesa más que el vídeo y casi ningún sitio lo admite. */
export const MAX_GIF_SECONDS = 30;
export const MAX_GIF_SIDE = 1080;
export const MAX_GIF_FPS = 25;

/** Lo que se pide al exportar un GIF. No tiene sonido, y siempre se repite. */
export const gifSettingsSchema = z.strictObject({
  width: z.int().min(16).max(MAX_GIF_SIDE),
  height: z.int().min(16).max(MAX_GIF_SIDE),
  fps: z.int().min(1).max(MAX_GIF_FPS),
  /** Tramo del proyecto, en flicks. */
  start: z.int().nonnegative(),
  duration: z
    .int()
    .positive()
    .max(MAX_GIF_SECONDS * FLICKS_PER_SECOND),
});
export type GifSettings = z.infer<typeof gifSettingsSchema>;

/** Fotogramas del GIF: los que empiezan dentro del tramo, sin pasar del final del proyecto. */
export function gifFrameCount(
  document: Pick<ProjectDocument, 'tracks'>,
  { fps, start, duration }: Pick<GifSettings, 'fps' | 'start' | 'duration'>,
): number {
  const available = Math.min(duration, projectDuration(document) - start);
  return Math.max(0, Math.ceil((available * fps) / FLICKS_PER_SECOND - 1e-6));
}

/** Instante del proyecto que se ve en un fotograma. */
export const gifFrameTime = ({ fps, start }: Pick<GifSettings, 'fps' | 'start'>, frame: number) =>
  start + Math.round((frame * FLICKS_PER_SECOND) / fps);
