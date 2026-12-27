import { CAPTION_STYLES, FILTER_NAMES } from '@framecut/core';
import { z } from 'zod';
import { SPEECH_LANGUAGES } from '@/features/editor/captions/speech-model';

export const TARGET_FORMATS = ['vertical', 'square', 'portrait', 'hd', 'original'] as const;
export const SPLITS = ['none', '30', '60', '90'] as const;
export const RECIPE_MUSIC = ['none', 'verano', 'relax', 'impulso', 'cine', 'noche'] as const;

/** Lo que se le hace a cada vídeo. Se guarda en el dispositivo: puede venir de otra versión. */
export const recipeSchema = z.object({
  format: z.enum(TARGET_FORMATS),
  /** Llenar el cuadro recortando, o enseñarlo entero sobre una copia desenfocada. */
  fit: z.enum(['cover', 'blur']),
  /** Quitar los silencios. */
  silences: z.boolean(),
  /** Acercar un poco la imagen en un corte sí y otro no. */
  punchIn: z.boolean(),
  captions: z.enum(['none', ...CAPTION_STYLES]),
  language: z.enum(SPEECH_LANGUAGES),
  /** Con el modelo de voz grande. */
  precise: z.boolean().default(false),
  /** Segundos que dura como mucho cada parte. */
  split: z.enum(SPLITS),
  title: z.string().max(120),
  handle: z.string().max(40),
  music: z.enum(RECIPE_MUSIC),
  filter: z.enum(['none', ...FILTER_NAMES]),
});
export type Recipe = z.infer<typeof recipeSchema>;

/** Lo que fija una plantilla. El idioma y el modelo de voz son de cada cual. */
type Style = Omit<Recipe, 'language' | 'precise'>;

const PLAIN: Style = {
  format: 'vertical',
  fit: 'cover',
  silences: false,
  punchIn: false,
  captions: 'none',
  split: 'none',
  title: '',
  handle: '',
  music: 'none',
  filter: 'none',
};

export const PRESETS = {
  talk: { ...PLAIN, silences: true, punchIn: true, captions: 'viral' },
  clips: { ...PLAIN, fit: 'blur', silences: true, captions: 'karaoke', split: '60' },
  music: { ...PLAIN, music: 'impulso', filter: 'vivid' },
  resize: { ...PLAIN, fit: 'blur' },
} as const satisfies Record<string, Style>;
export type PresetId = keyof typeof PRESETS;
export const PRESET_IDS = Object.keys(PRESETS) as PresetId[];

/** La plantilla de la que sale una receta, si no se ha tocado. El texto y el idioma son de cada cual. */
export const presetOf = (recipe: Recipe): PresetId | undefined =>
  PRESET_IDS.find((id) =>
    Object.entries(PRESETS[id]).every(
      ([key, value]) =>
        key === 'title' || key === 'handle' || recipe[key as keyof Recipe] === value,
    ),
  );

const KEY = 'framecut-receta';

export function loadRecipe(language: Recipe['language']): Recipe {
  const initial: Recipe = { ...PRESETS.talk, language, precise: false };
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
