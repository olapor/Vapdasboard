import { z } from 'zod';

const duration = z.int().positive();
const pixels = z.int().positive();

export const audioInfoSchema = z.strictObject({
  codec: z.string(),
  channels: z.int().positive(),
  sampleRate: z.int().positive(),
});

const base = {
  id: z.string().min(1),
  name: z.string().min(1),
  bytes: z.int().nonnegative(),
};

/**
 * Descripción de un archivo importado. El archivo en sí vive en el almacén de medios, con la misma
 * clave; aquí solo está lo que hace falta para editar sin abrirlo.
 */
export const assetSchema = z.discriminatedUnion('kind', [
  z.strictObject({
    ...base,
    kind: z.literal('video'),
    /** En flicks. */
    duration,
    /** Dimensiones tal como se ven, con el giro y la proporción de píxel ya aplicados. */
    width: pixels,
    height: pixels,
    /** Media del archivo. Puede ser variable; solo es informativa. */
    averageFrameRate: z.number().positive(),
    videoCodec: z.string(),
    /** `null` si no tiene audio o no se puede decodificar. */
    audio: audioInfoSchema.nullable(),
  }),
  z.strictObject({ ...base, kind: z.literal('audio'), duration, audio: audioInfoSchema }),
  z.strictObject({ ...base, kind: z.literal('image'), width: pixels, height: pixels }),
]);

export const MAX_ASSET_NAME_LENGTH = 255;
export const assetNameSchema = z.string().trim().min(1).max(MAX_ASSET_NAME_LENGTH);

export type AudioInfo = z.infer<typeof audioInfoSchema>;
export type Asset = z.infer<typeof assetSchema>;
export type AssetKind = Asset['kind'];
