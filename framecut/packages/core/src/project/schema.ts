import { z } from 'zod';
import { isSupportedFrameRate } from '../time';

export const SCHEMA_VERSION = 1;

export const MIN_DIMENSION = 16;
export const MAX_DIMENSION = 7680;
export const MAX_NAME_LENGTH = 120;

export const projectNameSchema = z.string().trim().min(1).max(MAX_NAME_LENGTH);

/** H.264 con submuestreo 4:2:0 exige dimensiones pares. */
export const dimensionSchema = z.int().min(MIN_DIMENSION).max(MAX_DIMENSION).multipleOf(2);

export const projectSettingsSchema = z.strictObject({
  width: dimensionSchema,
  height: dimensionSchema,
  frameRate: z
    .strictObject({ num: z.int().positive(), den: z.int().positive() })
    .refine(isSupportedFrameRate, 'Frecuencia de imagen no admitida'),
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
  // El esquema de clip se define en la Fase 3 junto al motor de timeline. Hasta entonces solo se
  // aceptan pistas vacías, para que no existan documentos con un formato sin definir.
  clips: z.array(z.never()),
});

export const projectDocumentSchema = z.strictObject({
  schemaVersion: z.literal(SCHEMA_VERSION),
  id: z.string().min(1),
  name: projectNameSchema,
  createdAt: z.iso.datetime(),
  settings: projectSettingsSchema,
  // El esquema de recurso se define en la Fase 2, junto a la importación.
  assets: z.record(z.string(), z.never()),
  /** De abajo arriba en el orden de composición. */
  tracks: z.array(trackSchema),
});

export type ProjectSettings = z.infer<typeof projectSettingsSchema>;
export type TrackKind = z.infer<typeof trackKindSchema>;
export type Track = z.infer<typeof trackSchema>;
export type ProjectDocument = z.infer<typeof projectDocumentSchema>;
