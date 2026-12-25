import { z } from 'zod';
import { IDENTITY_TRANSFORM, NEUTRAL_COLOR } from '../frame/graph';
import type { ColorAdjustments, LayerEffect, LayerTransform, TextStyle } from '../frame/graph';

export const MIN_SPEED = 0.1;
export const MAX_SPEED = 10;
export const MAX_TEXT_LENGTH = 2000;
export const MIN_TEXT_SIZE = 0.01;
export const MAX_TEXT_SIZE = 0.5;

export const speedSchema = z.number().min(MIN_SPEED).max(MAX_SPEED);

export const animatablePropertySchema = z.enum([
  'x',
  'y',
  'scale',
  'rotation',
  'opacity',
  'volume',
]);
export type AnimatableProperty = z.infer<typeof animatablePropertySchema>;

/** La escala no llega a cero: una imagen sin tamaño no se puede invertir al componer. */
export const PROPERTY_RANGES: Record<AnimatableProperty, { min: number; max: number }> = {
  x: { min: -5, max: 5 },
  y: { min: -5, max: 5 },
  scale: { min: 0.01, max: 10 },
  rotation: { min: -3600, max: 3600 },
  opacity: { min: 0, max: 1 },
  volume: { min: 0, max: 2 },
};

const inRange = (property: AnimatableProperty) =>
  z.number().min(PROPERTY_RANGES[property].min).max(PROPERTY_RANGES[property].max);

export const transformSchema = z.strictObject({
  x: inRange('x'),
  y: inRange('y'),
  scale: inRange('scale'),
  rotation: inRange('rotation'),
  opacity: inRange('opacity'),
}) satisfies z.ZodType<LayerTransform>;

const adjustment = z.number().min(-1).max(1);
export const colorSchema = z.strictObject({
  exposure: adjustment,
  contrast: adjustment,
  saturation: adjustment,
  temperature: adjustment,
  tint: adjustment,
}) satisfies z.ZodType<ColorAdjustments>;

export const effectTypeSchema = z.enum(['blur', 'vignette', 'grain', 'monochrome']);
export const effectSchema = z.strictObject({
  type: effectTypeSchema,
  amount: z.number().min(0).max(1),
}) satisfies z.ZodType<LayerEffect>;
export type EffectType = z.infer<typeof effectTypeSchema>;

const hexColor = z.string().regex(/^#[0-9a-f]{6}$/);
export const textStyleSchema = z.strictObject({
  content: z.string().max(MAX_TEXT_LENGTH),
  font: z.enum(['archivo', 'serif', 'mono']),
  weight: z.union([z.literal(400), z.literal(700)]),
  size: z.number().min(MIN_TEXT_SIZE).max(MAX_TEXT_SIZE),
  color: hexColor,
  align: z.enum(['left', 'center', 'right']),
  box: hexColor.nullable(),
}) satisfies z.ZodType<TextStyle>;

export const clipAudioSchema = z.strictObject({
  /** 1 es el volumen original. */
  volume: inRange('volume'),
  /** En flicks de la timeline: no cambian con la velocidad. */
  fadeIn: z.int().nonnegative(),
  fadeOut: z.int().nonnegative(),
  /** `false`: al cambiar la velocidad cambia también el tono, como en una cinta. */
  keepPitch: z.boolean().optional(),
});
export type ClipAudio = z.infer<typeof clipAudioSchema>;

export const curveSchema = z.enum(['linear', 'smooth']);
export type Curve = z.infer<typeof curveSchema>;

const keyframeList = (property: AnimatableProperty) =>
  z
    .array(
      z.strictObject({
        time: z.int(),
        value: inRange(property),
        /** Forma del tramo que va de este keyframe al siguiente. */
        curve: curveSchema,
      }),
    )
    .min(1)
    .refine(
      (list) =>
        list.every((item, index) => index === 0 || item.time > (list[index - 1]?.time ?? 0)),
      'Keyframes desordenados',
    )
    .exactOptional();

/**
 * Tiempos relativos al inicio del clip. Pueden quedar fuera de él: al recortar o dividir se conservan
 * los de la parte oculta, igual que el material del original. Así la animación no cambia en ningún
 * fotograma y vuelve entera al alargar el clip.
 */
export const keyframesSchema = z.strictObject({
  x: keyframeList('x'),
  y: keyframeList('y'),
  scale: keyframeList('scale'),
  rotation: keyframeList('rotation'),
  opacity: keyframeList('opacity'),
  volume: keyframeList('volume'),
});
export type Keyframes = z.infer<typeof keyframesSchema>;
export type Keyframe = NonNullable<Keyframes[AnimatableProperty]>[number];

/** Posición y duración son múltiplos exactos de un fotograma del proyecto. */
const base = {
  id: z.string().min(1),
  start: z.int().nonnegative(),
  duration: z.int().positive(),
  transform: transformSchema,
  color: colorSchema,
  /** En orden de aplicación. Como mucho uno de cada tipo. */
  effects: z
    .array(effectSchema)
    .refine(
      (list) => new Set(list.map(({ type }) => type)).size === list.length,
      'Efecto repetido',
    ),
  keyframes: keyframesSchema,
};

/** Tramo de un recurso. `sourceIn` y `sourceOut` delimitan lo que se usa del original. */
export const mediaClipSchema = z.strictObject({
  ...base,
  kind: z.literal('media'),
  assetId: z.string().min(1),
  sourceIn: z.int().nonnegative(),
  sourceOut: z.int().positive(),
  speed: speedSchema,
  audio: clipAudioSchema,
});

export const textClipSchema = z.strictObject({
  ...base,
  kind: z.literal('text'),
  text: textStyleSchema,
});

export const clipSchema = z.discriminatedUnion('kind', [mediaClipSchema, textClipSchema]);

export type MediaClip = z.infer<typeof mediaClipSchema>;
export type TextClip = z.infer<typeof textClipSchema>;
export type Clip = z.infer<typeof clipSchema>;

export const clipEnd = (clip: Pick<Clip, 'start' | 'duration'>) => clip.start + clip.duration;

export const DEFAULT_AUDIO: ClipAudio = { volume: 1, fadeIn: 0, fadeOut: 0 };

export const DEFAULT_TEXT: TextStyle = {
  content: '',
  font: 'archivo',
  weight: 700,
  size: 0.12,
  color: '#ffffff',
  align: 'center',
  box: null,
};

/** Un clip recién creado no altera nada. Devuelve objetos nuevos: nadie comparte los de otro. */
const untouched = () => ({
  transform: { ...IDENTITY_TRANSFORM },
  color: { ...NEUTRAL_COLOR },
  effects: [],
  keyframes: {},
});

/** Lo que la versión 1 del documento no guardaba de sus clips. */
export const mediaClipDefaults = () => ({
  kind: 'media' as const,
  ...untouched(),
  audio: { ...DEFAULT_AUDIO },
});

type MediaClipInput = Pick<
  MediaClip,
  'id' | 'assetId' | 'start' | 'duration' | 'sourceIn' | 'sourceOut' | 'speed'
>;

export const createMediaClip = (input: MediaClipInput): MediaClip => ({
  ...mediaClipDefaults(),
  ...input,
});

export type TextPreset = 'title' | 'subtitle';

const PRESETS: Record<TextPreset, { text: Partial<TextStyle>; y: number }> = {
  title: { text: {}, y: 0 },
  subtitle: { text: { size: 0.055, weight: 400, box: '#000000' }, y: 0.38 },
};

export function createTextClip(
  input: Pick<TextClip, 'id' | 'start' | 'duration'> & { preset: TextPreset; content: string },
): TextClip {
  const { preset, content, ...position } = input;
  const { text, y } = PRESETS[preset];
  const clip = { kind: 'text' as const, ...untouched(), ...position };
  return {
    ...clip,
    transform: { ...clip.transform, y },
    text: { ...DEFAULT_TEXT, ...text, content },
  };
}
