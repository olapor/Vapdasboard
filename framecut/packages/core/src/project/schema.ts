import { z } from 'zod';
import { isSupportedFrameRate } from '../time';
import { assetSchema } from './asset';
import { clipEnd, clipSchema } from './clip';
import { lutSchema, MAX_LUTS } from './lut';
import { contiguousPairs, maxTransition, transitionSchema } from './transition';

export const SCHEMA_VERSION = 5;

export const MIN_DIMENSION = 16;
export const MAX_DIMENSION = 7680;
export const MAX_NAME_LENGTH = 120;

export const projectNameSchema = z.string().trim().min(1).max(MAX_NAME_LENGTH);

/** H.264 con submuestreo 4:2:0 exige dimensiones pares. */
export const dimensionSchema = z.int().min(MIN_DIMENSION).max(MAX_DIMENSION).multipleOf(2);

export const frameRateSchema = z
  .strictObject({ num: z.int().positive(), den: z.int().positive() })
  .refine(isSupportedFrameRate, 'Frecuencia de imagen no admitida');

export const projectSettingsSchema = z.strictObject({
  width: dimensionSchema,
  height: dimensionSchema,
  frameRate: frameRateSchema,
  sampleRate: z.union([z.literal(44100), z.literal(48000)]),
  background: z.string().regex(/^#[0-9a-f]{6}$/),
});

export const trackKindSchema = z.enum(['video', 'audio', 'text']);

export const trackSchema = z.strictObject({
  id: z.string().min(1),
  kind: trackKindSchema,
  name: z.string().min(1).max(MAX_NAME_LENGTH),
  muted: z.boolean(),
  hidden: z.boolean(),
  locked: z.boolean(),
  /** Ordenados por posición y sin solaparse. */
  clips: z.array(clipSchema),
  transitions: z.array(transitionSchema),
});

export const projectDocumentSchema = z
  .strictObject({
    schemaVersion: z.literal(SCHEMA_VERSION),
    id: z.string().min(1),
    name: projectNameSchema,
    createdAt: z.iso.datetime(),
    settings: projectSettingsSchema,
    assets: z.record(z.string(), assetSchema),
    /** De abajo arriba en el orden de composición. */
    tracks: z.array(trackSchema),
    /** Momentos señalados por el usuario, en orden y sin repetir. */
    markers: z.array(z.int().nonnegative()),
    /** Tablas de color importadas. */
    luts: z.array(lutSchema).max(MAX_LUTS).exactOptional(),
  })
  .superRefine((document, context) => {
    document.tracks.forEach((track, trackIndex) => {
      let end = 0;
      track.clips.forEach((clip, index) => {
        const fail = (message: string) =>
          context.addIssue({
            code: 'custom',
            message,
            path: ['tracks', trackIndex, 'clips', index],
          });
        if (clip.start < end) fail('Clip solapado o desordenado');
        end = clipEnd(clip);
        if (clip.kind !== 'media') return;
        if (!Object.hasOwn(document.assets, clip.assetId)) fail('Recurso inexistente');
        if (clip.sourceOut <= clip.sourceIn) fail('Tramo de origen vacío');
        if (clip.ramp && clip.speed !== 1) fail('Curva de velocidad y velocidad fija a la vez');
        if (clip.audio.fadeIn + clip.audio.fadeOut > clip.duration) fail('Fundidos solapados');
      });
      if (track.transitions.length === 0) return;
      const pairs = new Map(contiguousPairs(track).map((pair) => [pair.from.id, pair]));
      track.transitions.forEach((transition, index) => {
        const pair = pairs.get(transition.from);
        pairs.delete(transition.from);
        if (
          pair?.to.id !== transition.to ||
          transition.duration > maxTransition(pair.from, pair.to)
        ) {
          context.addIssue({
            code: 'custom',
            message: 'Transición sin clips contiguos o demasiado larga',
            path: ['tracks', trackIndex, 'transitions', index],
          });
        }
      });
    });
  });

export type ProjectSettings = z.infer<typeof projectSettingsSchema>;
export type TrackKind = z.infer<typeof trackKindSchema>;
export type Track = z.infer<typeof trackSchema>;
export type ProjectDocument = z.infer<typeof projectDocumentSchema>;
