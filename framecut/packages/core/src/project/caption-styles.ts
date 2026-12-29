import type { TextHighlight, TextStyle } from '../frame/graph';
import { FLICKS_PER_SECOND } from '../time';
import { DEFAULT_TEXT } from './clip';
import type { TextClip } from './clip';
import { TEXT_PRESETS } from './text-presets';

export type CaptionStyle =
  | 'classic'
  | 'clean'
  | 'karaoke'
  | 'marker'
  | 'viral'
  | 'words'
  | 'cinema'
  | 'comic'
  | 'neon'
  | 'impact'
  | 'bold'
  | 'fire'
  | 'ice'
  | 'podcast'
  | 'interview'
  | 'sticker'
  | 'alert'
  | 'news'
  | 'keywords'
  | 'money'
  | 'danger'
  | 'marker-lime'
  | 'marker-red'
  | 'gamer'
  | 'arcade'
  | 'street'
  | 'city'
  | 'radio'
  | 'stream'
  | 'marker-pen'
  | 'note'
  | 'elegant';

interface CaptionLook {
  text: Partial<TextStyle>;
  highlight?: TextHighlight;
  animation?: TextClip['animation']['in'];
}

const pop = (seconds: number) => ({
  type: 'scale' as const,
  duration: Math.round(seconds * FLICKS_PER_SECOND),
});
const SHADOW = { color: '#000000', opacity: 0.75, blur: 0.25, distance: 0.05, angle: 90 };

const slide = (to: 'up') => ({
  type: `slide-${to}` as const,
  duration: Math.round(0.18 * FLICKS_PER_SECOND),
});
/** Contorno negro. */
const ink = (width: number) => ({ color: '#000000', width });
const glow = (color: string, blur: number) => ({ color, opacity: 1, blur, distance: 0, angle: 0 });
/** Sombra dura, sin difuminar, hacia abajo a la derecha. */
const drop = (color: string) => ({ color, opacity: 1, blur: 0, distance: 0.09, angle: 45 });

const LOOKS: Record<CaptionStyle, CaptionLook> = {
  classic: { text: TEXT_PRESETS.subtitle.text ?? {} },
  clean: { text: { font: 'montserrat', size: 0.055, shadow: SHADOW } },
  karaoke: {
    text: { font: 'montserrat', size: 0.06, outline: { color: '#000000', width: 0.08 } },
    highlight: { type: 'fill', color: '#ffd21f' },
  },
  marker: {
    text: { font: 'montserrat', size: 0.06, shadow: SHADOW },
    highlight: { type: 'box', color: '#6d28d9' },
  },
  viral: {
    text: {
      font: 'anton',
      weight: 400,
      size: 0.08,
      letterSpacing: 0.02,
      outline: { color: '#000000', width: 0.1 },
    },
    highlight: { type: 'color', color: '#4dff6a' },
    animation: pop(0.15),
  },
  words: {
    text: { font: 'archivo', size: 0.065, outline: { color: '#000000', width: 0.08 } },
    highlight: { type: 'appear', color: '#ffb020' },
  },
  cinema: {
    text: { font: 'playfair', weight: 400, italic: true, size: 0.055, shadow: SHADOW },
  },
  comic: {
    text: {
      font: 'bangers',
      weight: 400,
      size: 0.085,
      color: '#ffffff',
      letterSpacing: 0.03,
      outline: { color: '#101010', width: 0.1 },
    },
    highlight: { type: 'color', color: '#ffd21f' },
    animation: pop(0.2),
  },
  neon: {
    text: {
      font: 'pacifico',
      weight: 400,
      size: 0.065,
      color: '#fff0fb',
      shadow: { color: '#ff2bd1', opacity: 1, blur: 0.45, distance: 0, angle: 0 },
    },
    highlight: { type: 'color', color: '#ff7be5' },
  },
  impact: {
    text: { font: 'anton', weight: 400, caps: true, size: 0.085, outline: ink(0.12) },
    highlight: { type: 'color', color: '#ffe600' },
    animation: pop(0.12),
  },
  bold: {
    text: { font: 'montserrat', caps: true, size: 0.06, outline: ink(0.12) },
    highlight: { type: 'color', color: '#ffd21f' },
    animation: pop(0.12),
  },
  fire: {
    text: {
      font: 'anton',
      weight: 400,
      caps: true,
      size: 0.08,
      outline: ink(0.1),
      shadow: glow('#ff5a00', 0.35),
    },
    highlight: { type: 'fill', color: '#ff8a1f' },
  },
  ice: {
    text: { font: 'montserrat', size: 0.06, outline: { color: '#06283d', width: 0.1 } },
    highlight: { type: 'fill', color: '#6fe3ff' },
  },
  podcast: {
    text: { font: 'montserrat', size: 0.05, box: '#101014', boxOpacity: 0.82, boxRadius: 0.35 },
    highlight: { type: 'color', color: '#ffd21f' },
  },
  interview: {
    text: {
      font: 'archivo',
      size: 0.048,
      box: '#ffffff',
      boxOpacity: 0.96,
      boxRadius: 0.25,
      color: '#111111',
    },
    highlight: { type: 'color', color: '#c2185b' },
  },
  sticker: {
    text: { font: 'montserrat', size: 0.055, box: '#ffffff', boxRadius: 1, color: '#111111' },
    animation: pop(0.18),
  },
  alert: {
    text: {
      font: 'bebas',
      weight: 400,
      size: 0.085,
      letterSpacing: 0.03,
      box: '#e11d2e',
      boxRadius: 0.12,
    },
    animation: slide('up'),
  },
  news: {
    text: { font: 'oswald', caps: true, size: 0.055, box: '#0b2a6b', boxRadius: 0 },
    highlight: { type: 'color', color: '#ffd21f' },
  },
  keywords: {
    text: { font: 'montserrat', size: 0.06, outline: ink(0.08) },
    highlight: { type: 'keywords', color: '#ffd21f' },
  },
  money: {
    text: { font: 'montserrat', caps: true, size: 0.06, outline: ink(0.1) },
    highlight: { type: 'keywords', color: '#39e075' },
    animation: pop(0.12),
  },
  danger: {
    text: { font: 'oswald', caps: true, size: 0.07, outline: ink(0.09) },
    highlight: { type: 'keywords', color: '#ff3b3b' },
  },
  'marker-lime': {
    text: { font: 'archivo', caps: true, size: 0.055, outline: ink(0.06) },
    highlight: { type: 'box', color: '#2f8f1f' },
  },
  'marker-red': {
    text: { font: 'oswald', caps: true, size: 0.068, shadow: SHADOW },
    highlight: { type: 'box', color: '#d81f2a' },
    animation: pop(0.12),
  },
  gamer: {
    text: {
      font: 'bangers',
      weight: 400,
      size: 0.09,
      letterSpacing: 0.04,
      color: '#f4ecff',
      outline: { color: '#3b0f7a', width: 0.14 },
    },
    highlight: { type: 'color', color: '#5dffb0' },
    animation: pop(0.12),
  },
  arcade: {
    text: {
      font: 'jetbrains',
      caps: true,
      size: 0.055,
      color: '#7dff9a',
      shadow: glow('#1aff5c', 0.4),
    },
    highlight: { type: 'appear', color: '#7dff9a' },
  },
  street: {
    text: {
      font: 'oswald',
      caps: true,
      italic: true,
      size: 0.072,
      letterSpacing: 0.02,
      outline: ink(0.1),
      shadow: drop('#f59e0b'),
    },
    highlight: { type: 'color', color: '#ffc24b' },
    animation: pop(0.12),
  },
  city: {
    text: {
      font: 'bebas',
      weight: 400,
      size: 0.09,
      letterSpacing: 0.05,
      color: '#ffe3f4',
      shadow: drop('#d61f8d'),
    },
    highlight: { type: 'fill', color: '#4be1ff' },
  },
  radio: {
    text: {
      font: 'jetbrains',
      size: 0.045,
      box: '#071b12',
      boxOpacity: 0.85,
      boxRadius: 0.15,
      color: '#d7ffe6',
    },
    highlight: { type: 'fill', color: '#46f08a' },
  },
  stream: {
    text: { font: 'montserrat', size: 0.055, box: '#7c3aed', boxRadius: 0.3 },
    highlight: { type: 'color', color: '#ffe45c' },
    animation: slide('up'),
  },
  'marker-pen': {
    text: { font: 'marker', weight: 400, size: 0.068, shadow: SHADOW },
    highlight: { type: 'color', color: '#ff8fb1' },
  },
  note: {
    text: { font: 'caveat', size: 0.085, box: '#ffe98a', boxRadius: 0.08, color: '#2b2412' },
    animation: slide('up'),
  },
  elegant: {
    text: { font: 'dm-serif', weight: 400, size: 0.062, shadow: SHADOW },
    highlight: { type: 'color', color: '#f3cf8a' },
  },
};

export const CAPTION_STYLES = Object.keys(LOOKS) as CaptionStyle[];

/** Aspecto completo de una plantilla: lo que no menciona vuelve a su valor de partida. */
export function captionLook(style: CaptionStyle): {
  /** Con el contenido vacío: lo pone cada subtítulo. */
  text: TextStyle;
  highlight: TextHighlight | null;
  animation: TextClip['animation'];
} {
  const { text, highlight, animation } = LOOKS[style];
  return {
    text: { ...DEFAULT_TEXT, ...text },
    highlight: highlight ?? null,
    animation: { in: animation ?? null, out: null },
  };
}
