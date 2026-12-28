import { z } from 'zod';
import { dimensionSchema, frameRateSchema } from '../project/schema';
import type { ProjectDocument } from '../project/schema';
import { frameDuration } from '../time';
import { projectDuration } from '../timeline/track';

export const MIN_VIDEO_BITRATE = 250_000;
export const MAX_VIDEO_BITRATE = 100_000_000;

/** Lo que se pide al exportar un MP4 (H.264 y AAC). Lo usan el navegador y el servidor. */
export const exportSettingsSchema = z.strictObject({
  width: dimensionSchema,
  height: dimensionSchema,
  frameRate: frameRateSchema,
  /** En bits por segundo. */
  videoBitrate: z.int().min(MIN_VIDEO_BITRATE).max(MAX_VIDEO_BITRATE),
  audioBitrate: z.union([z.literal(128_000), z.literal(192_000), z.literal(256_000)]),
});

export type ExportSettings = z.infer<typeof exportSettingsSchema>;

/** Fotogramas del archivo. El último cubre el final del proyecto aunque los fps sean otros. */
export function exportFrameCount(
  document: Pick<ProjectDocument, 'tracks'>,
  { frameRate }: Pick<ExportSettings, 'frameRate'>,
): number {
  return Math.ceil(projectDuration(document) / frameDuration(frameRate));
}
