import { CAPTION_STYLES, FILTER_NAMES } from '@framecut/core';
import { z } from 'zod';
import { SPEECH_LANGUAGES } from '@/features/editor/captions/speech-model';

export const TARGET_FORMATS = ['vertical', 'square', 'portrait', 'hd', 'original'] as const;
export const FITS = ['cover', 'follow', 'duo', 'facecam', 'blur'] as const;
export const SPLITS = ['none', '15', '30', '60', '90'] as const;
/** Todo el vídeo en partes seguidas, o solo los mejores momentos. */
export const BEST = ['all', '3', '5'] as const;
/** Segundos de antes de cada momento, para que se entienda de dónde viene. */
export const LEADS = ['0', '3', '5'] as const;
/** Cuántas versiones salen de cada clip. */
export const VERSIONS = ['1', '2', '3', '5'] as const;
export const WORDS_PER_LINE = ['auto', '1', '2', '3', '5'] as const;
export const RECIPE_MUSIC = ['none', 'verano', 'relax', 'impulso', 'cine', 'noche'] as const;

/** Lo que se le hace a cada vídeo. Se guarda en el dispositivo: puede venir de otra versión. */
export const recipeSchema = z.object({
  format: z.enum(TARGET_FORMATS),
  /**
   * Cómo ocupa el cuadro: recortando por el centro, siguiendo a quien habla, con dos personas una encima de
   * otra, con la cámara de quien juega arriba, o entero sobre una copia desenfocada.
   */
  fit: z.enum(FITS),
  /** Quitar los silencios. */
  silences: z.boolean(),
  /** Quitar las frases que se dejan a medias o se repiten, y quedarse con la última. */
  retakes: z.boolean().default(false),
  /** Acercar un poco la imagen en un corte sí y otro no. */
  punchIn: z.boolean(),
  captions: z.enum(['none', ...CAPTION_STYLES]),
  /** Palabras que se ven a la vez. */
  words: z.enum(WORDS_PER_LINE).default('auto'),
  language: z.enum(SPEECH_LANGUAGES),
  /** Con el modelo de voz grande. */
  precise: z.boolean().default(false),
  /** Segundos que dura como mucho cada parte. */
  split: z.enum(SPLITS),
  /** Cuántos momentos elegir al partir. */
  best: z.enum(BEST).default('all'),
  /** Enseñar los momentos y esperar a que se elijan, antes de crear nada. */
  pick: z.boolean().default(true),
  lead: z.enum(LEADS).default('0'),
  versions: z.enum(VERSIONS).default('1'),
  /** Ponerle a cada momento su primera frase como titular. */
  headlines: z.boolean().default(false),
  /** De qué tienen que hablar los momentos. */
  about: z.string().max(120).default(''),
  title: z.string().max(120),
  handle: z.string().max(40),
  /** Color propio para la palabra que suena y el titular. Vacío, los de la plantilla. */
  color: z
    .string()
    .regex(/^(#[0-9a-f]{6})?$/)
    .default(''),
  music: z.enum(RECIPE_MUSIC),
  filter: z.enum(['none', ...FILTER_NAMES]),
});
export type Recipe = z.infer<typeof recipeSchema>;

/** Lo que es de cada cual: ni lo fija una plantilla ni se comparte. */
export const personal = ({ title, handle, color, language, precise, about }: Recipe) => ({
  ...{ title, handle, color, language, precise, about },
});

/** Lo que fija una plantilla. */
type Style = Omit<Recipe, keyof ReturnType<typeof personal>>;

const PLAIN: Style = {
  format: 'vertical',
  fit: 'cover',
  silences: false,
  retakes: false,
  punchIn: false,
  captions: 'none',
  split: 'none',
  best: 'all',
  pick: true,
  words: 'auto',
  lead: '0',
  versions: '1',
  headlines: false,
  music: 'none',
  filter: 'none',
};

export const PRESETS = {
  talk: {
    ...PLAIN,
    fit: 'follow',
    silences: true,
    retakes: true,
    punchIn: true,
    captions: 'viral',
  },
  clips: {
    ...{ ...PLAIN, fit: 'follow', silences: true, captions: 'karaoke' },
    ...{ split: '60', best: '5', headlines: true },
  },
  podcast: { ...PLAIN, fit: 'duo', silences: true, captions: 'marker', split: '60', best: '3' },
  gaming: { ...PLAIN, fit: 'facecam', captions: 'viral', split: '30', best: '5' },
  music: { ...PLAIN, music: 'impulso', filter: 'vivid' },
  resize: { ...PLAIN, fit: 'blur' },
} as const satisfies Record<string, Style>;
export type PresetId = keyof typeof PRESETS;
export const PRESET_IDS = Object.keys(PRESETS) as PresetId[];

/** La plantilla de la que sale una receta, si no se ha tocado. */
export const presetOf = (recipe: Recipe): PresetId | undefined =>
  PRESET_IDS.find((id) =>
    Object.entries(PRESETS[id]).every(([key, value]) => recipe[key as keyof Recipe] === value),
  );

/** Hay que saber qué se dice para elegir momentos o quitar tomas falladas. */
export const cutsBySpeech = ({ retakes, split, best }: Recipe): boolean =>
  retakes || (split !== 'none' && best !== 'all');

/** Si hace falta escuchar el vídeo, y por tanto el modelo de voz. */
export const needsSpeech = (recipe: Recipe): boolean =>
  recipe.captions !== 'none' || cutsBySpeech(recipe);

/** Si hay que buscar las caras. */
export const needsFaces = (fit: Recipe['fit']): boolean =>
  fit === 'follow' || fit === 'duo' || fit === 'facecam';

/** Para que las versiones de un clip no se parezcan entre sí. */
const ROTATION = ['bold', 'marker', 'impact', 'keywords', 'karaoke', 'sticker'] as const;
const FILTER_ROTATION = ['none', 'vivid', 'warm', 'cool', 'cinema', 'matte'] as const;

/** La receta y sus variantes: cambia el estilo de los subtítulos o, si no hay, el filtro. */
export function versionsOf(recipe: Recipe): Recipe[] {
  const { captions, filter, versions } = recipe;
  const others =
    captions === 'none'
      ? FILTER_ROTATION.filter((other) => other !== filter).map((other) => ({ filter: other }))
      : ROTATION.filter((other) => other !== captions).map((other) => ({ captions: other }));
  return [
    recipe,
    ...others.slice(0, Number(versions) - 1).map((style) => ({ ...recipe, ...style })),
  ];
}

const KEY = 'framecut-receta';

export function loadRecipe(language: Recipe['language']): Recipe {
  const initial: Recipe = {
    ...PRESETS.talk,
    ...{ title: '', handle: '', color: '', about: '', language, precise: false },
  };
  try {
    const saved = recipeSchema.safeParse(JSON.parse(localStorage.getItem(KEY) ?? 'null'));
    return saved.success ? saved.data : initial;
  } catch {
    return initial;
  }
}

export function saveRecipe(recipe: Recipe): void {
  try {
    localStorage.setItem(KEY, JSON.stringify(recipe));
  } catch {
    // Sin almacenamiento, la próxima vez se empieza de nuevo.
  }
}
