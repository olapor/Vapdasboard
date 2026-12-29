import { z } from 'zod';
import { clipLutSchema } from './lut';
import { IDENTITY_TRANSFORM, NEUTRAL_COLOR, neutralCurves, neutralFraming } from '../frame/graph';
import type {
  BlendMode,
  ChromaKey,
  ColorAdjustments,
  Framing,
  LayerEffect,
  LayerTransform,
  TextHighlight,
  TextStyle,
  ToneCurves,
} from '../frame/graph';
import { deepCopy } from './deep-copy';
import { TEXT_PRESETS } from './text-presets';
import type { TextPreset } from './text-presets';

export const MIN_SPEED = 0.1;
export const MAX_SPEED = 10;
export const MAX_TEXT_LENGTH = 2000;
export const MIN_TEXT_SIZE = 0.01;
export const MAX_TEXT_SIZE = 0.5;
/** Entre dos lados opuestos siempre queda algo de imagen. */
export const MAX_CROP = 0.95;
export const MAX_CURVE_POINTS = 16;

export const speedSchema = z.number().min(MIN_SPEED).max(MAX_SPEED);

export const MAX_SPEED_POINTS = 16;

/**
 * Curva de velocidad. Cada punto está en un instante del original, no del clip, y puede quedar fuera de lo
 * que se usa: así, recortar o dividir no cambia a qué velocidad va ningún fotograma.
 */
export const speedRampSchema = z
  .array(z.strictObject({ at: z.int(), speed: speedSchema }))
  .min(2)
  .max(MAX_SPEED_POINTS)
  .refine(
    (list) => list.every(({ at }, index) => index === 0 || at > (list[index - 1]?.at ?? 0)),
    'Puntos de velocidad desordenados',
  );
export type SpeedPoint = z.infer<typeof speedRampSchema>[number];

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
  highlights: adjustment,
  shadows: adjustment,
}) satisfies z.ZodType<ColorAdjustments>;

const fraction = z.number().min(0).max(1);
const hexColor = z.string().regex(/^#[0-9a-f]{6}$/);

const cropSide = z.number().min(0).max(MAX_CROP);
/** Margen para el redondeo de la suma. */
const CROP_LIMIT = MAX_CROP + 1e-9;
export const cropSchema = z
  .strictObject({ left: cropSide, top: cropSide, right: cropSide, bottom: cropSide })
  .refine(
    ({ left, top, right, bottom }) => left + right <= CROP_LIMIT && top + bottom <= CROP_LIMIT,
    'El recorte no deja imagen',
  );

export const framingSchema = z.strictObject({
  fit: z.enum(['contain', 'cover', 'stretch']),
  crop: cropSchema,
  flipX: z.boolean(),
  flipY: z.boolean(),
  radius: fraction,
}) satisfies z.ZodType<Framing>;

export const blendModeSchema = z.enum([
  'normal',
  'multiply',
  'darken',
  'color-burn',
  'screen',
  'lighten',
  'add',
  'color-dodge',
  'overlay',
  'soft-light',
  'hard-light',
  'difference',
]) satisfies z.ZodType<BlendMode>;

export const chromaSchema = z.strictObject({
  color: hexColor,
  tolerance: fraction,
  softness: fraction,
  spill: fraction,
}) satisfies z.ZodType<ChromaKey>;

/** Vacía, o de un extremo a otro con los puntos en orden. */
export const curvePointsSchema = z
  .array(z.strictObject({ x: fraction, y: fraction }))
  .max(MAX_CURVE_POINTS)
  .refine(
    (list) =>
      list.length !== 1 &&
      list.every(({ x }, index) => index === 0 || x > (list[index - 1]?.x ?? 0)),
    'Curva desordenada o con un solo punto',
  );

export const curvesSchema = z.strictObject({
  master: curvePointsSchema,
  red: curvePointsSchema,
  green: curvePointsSchema,
  blue: curvePointsSchema,
}) satisfies z.ZodType<ToneCurves>;

export const effectTypeSchema = z.enum([
  'blur',
  'backdrop',
  'sharpen',
  'glow',
  'vignette',
  'grain',
  'monochrome',
  'pixelate',
  'aberration',
  'glitch',
]);
export const effectSchema = z.strictObject({
  type: effectTypeSchema,
  amount: z.number().min(0).max(1),
}) satisfies z.ZodType<LayerEffect>;
export type EffectType = z.infer<typeof effectTypeSchema>;

export const textStyleSchema = z.strictObject({
  content: z.string().max(MAX_TEXT_LENGTH),
  font: z.enum([
    'archivo',
    'montserrat',
    'oswald',
    'anton',
    'bebas',
    'playfair',
    'dm-serif',
    'jetbrains',
    'caveat',
    'pacifico',
    'bangers',
    'marker',
    'serif',
    'mono',
  ]),
  weight: z.union([z.literal(400), z.literal(700)]),
  italic: z.boolean(),
  caps: z.boolean().optional(),
  size: z.number().min(MIN_TEXT_SIZE).max(MAX_TEXT_SIZE),
  color: hexColor,
  align: z.enum(['left', 'center', 'right']),
  box: hexColor.nullable(),
  boxOpacity: fraction,
  boxRadius: fraction,
  letterSpacing: z.number().min(-0.2).max(1),
  lineHeight: z.number().min(0.7).max(3),
  outline: z.strictObject({ color: hexColor, width: z.number().min(0.01).max(0.3) }).nullable(),
  shadow: z
    .strictObject({
      color: hexColor,
      opacity: fraction,
      blur: fraction,
      distance: fraction,
      angle: z.number().min(-180).max(180),
    })
    .nullable(),
}) satisfies z.ZodType<TextStyle>;

export const textHighlightSchema = z.strictObject({
  type: z.enum(['color', 'box', 'fill', 'appear', 'keywords']),
  color: hexColor,
}) satisfies z.ZodType<TextHighlight>;

export const textAnimationTypeSchema = z.enum([
  'fade',
  'slide-up',
  'slide-down',
  'slide-left',
  'slide-right',
  'scale',
  'type',
]);
export type TextAnimationType = z.infer<typeof textAnimationTypeSchema>;

/** Duración en flicks. Si el clip es más corto, se acorta al verse, sin cambiar lo guardado. */
export const textAnimationSchema = z.strictObject({
  type: textAnimationTypeSchema,
  duration: z.int().positive(),
});
export type TextAnimation = z.infer<typeof textAnimationSchema>;

/** Las de un vídeo o una imagen: las mismas, salvo la de escribir. */
export const mediaAnimationSchema = textAnimationSchema.extend({
  type: textAnimationTypeSchema.exclude(['type']),
});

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
  curves: curvesSchema,
  lut: clipLutSchema.exactOptional(),
  blend: blendModeSchema,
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
  /** Sustituye a `speed`, que entonces vale 1. */
  ramp: speedRampSchema.exactOptional(),
  audio: clipAudioSchema,
  framing: framingSchema,
  chroma: chromaSchema.nullable(),
  animation: z.strictObject({
    in: mediaAnimationSchema.nullable(),
    out: mediaAnimationSchema.nullable(),
  }),
});

export const textClipSchema = z.strictObject({
  ...base,
  kind: z.literal('text'),
  text: textStyleSchema,
  animation: z.strictObject({
    in: textAnimationSchema.nullable(),
    out: textAnimationSchema.nullable(),
  }),
  /** Resalta la palabra que suena. */
  highlight: textHighlightSchema.exactOptional(),
  /**
   * Cuándo empieza cada palabra, desde el inicio del clip y, como los keyframes, puede que fuera de él. Si no
   * hay tantas como en el texto, no se usan.
   */
  words: z.array(z.int()).max(MAX_TEXT_LENGTH).exactOptional(),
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
  italic: false,
  boxOpacity: 1,
  boxRadius: 0,
  letterSpacing: 0,
  lineHeight: 1.2,
  outline: null,
  shadow: null,
};

export const DEFAULT_CHROMA: ChromaKey = {
  color: '#00b140',
  tolerance: 0.35,
  softness: 0.15,
  spill: 0.6,
};

/** Un clip recién creado no altera nada. Devuelve objetos nuevos: nadie comparte los de otro. */
const untouched = () => ({
  transform: { ...IDENTITY_TRANSFORM },
  color: { ...NEUTRAL_COLOR },
  curves: neutralCurves(),
  blend: 'normal' as const,
  effects: [],
  keyframes: {},
});

const mediaClipDefaults = () => ({
  kind: 'media' as const,
  ...untouched(),
  audio: { ...DEFAULT_AUDIO },
  framing: neutralFraming(),
  chroma: null,
  animation: { in: null, out: null },
});

type MediaClipInput = Pick<
  MediaClip,
  'id' | 'assetId' | 'start' | 'duration' | 'sourceIn' | 'sourceOut' | 'speed'
>;

export const createMediaClip = (input: MediaClipInput): MediaClip => ({
  ...mediaClipDefaults(),
  ...input,
});

type TextClipInput = Pick<TextClip, 'id' | 'start' | 'duration'> & {
  preset: TextPreset;
  content: string;
};

export function createTextClip({ preset, content, ...position }: TextClipInput): TextClip {
  const { text = {}, transform = {}, animation = {} } = TEXT_PRESETS[preset];
  const clip = { kind: 'text' as const, ...untouched(), ...position };
  // Copia profunda: los estilos llevan objetos dentro y nadie debe compartir los del catálogo.
  return deepCopy({
    ...clip,
    transform: { ...clip.transform, ...transform },
    text: { ...DEFAULT_TEXT, ...text, content },
    animation: { in: null, out: null, ...animation },
  });
}
