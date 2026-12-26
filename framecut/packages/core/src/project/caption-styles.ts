import type { TextHighlight, TextStyle } from '../frame/graph';
import { FLICKS_PER_SECOND } from '../time';
import { DEFAULT_TEXT } from './clip';
import type { TextClip } from './clip';
import { TEXT_PRESETS } from './text-presets';

export type CaptionStyle =
  'classic' | 'clean' | 'karaoke' | 'marker' | 'viral' | 'words' | 'cinema' | 'comic' | 'neon';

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
