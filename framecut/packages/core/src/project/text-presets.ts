import type { LayerTransform, TextStyle } from '../frame/graph';
import { FLICKS_PER_SECOND } from '../time';
import type { TextClip } from './clip';

export type TextPreset =
  | 'title'
  | 'subtitle'
  | 'headline'
  | 'cinema'
  | 'elegant'
  | 'lower-third'
  | 'caption'
  | 'comic'
  | 'neon'
  | 'typewriter'
  | 'handwritten'
  | 'label';

/** Punto de partida de un texto: estilo, sitio y animación. Después se cambia todo como en cualquiera. */
interface TextPresetDefinition {
  text?: Partial<TextStyle>;
  transform?: Partial<LayerTransform>;
  animation?: Partial<TextClip['animation']>;
}

const seconds = (value: number) => Math.round(value * FLICKS_PER_SECOND);
const SOFT_SHADOW = { color: '#000000', opacity: 0.6, blur: 0.25, distance: 0.06, angle: 45 };

export const TEXT_PRESETS: Record<TextPreset, TextPresetDefinition> = {
  title: {},
  subtitle: { text: { size: 0.055, weight: 400, box: '#000000' }, transform: { y: 0.38 } },
  headline: {
    text: { font: 'anton', weight: 400, size: 0.2, letterSpacing: 0.01, lineHeight: 1.1 },
    animation: {
      in: { type: 'scale', duration: seconds(0.5) },
      out: { type: 'fade', duration: seconds(0.3) },
    },
  },
  cinema: {
    text: { font: 'montserrat', weight: 400, size: 0.07, letterSpacing: 0.45 },
    animation: {
      in: { type: 'fade', duration: seconds(1.2) },
      out: { type: 'fade', duration: seconds(1) },
    },
  },
  elegant: {
    text: { font: 'playfair', weight: 400, italic: true, size: 0.13, shadow: SOFT_SHADOW },
    animation: {
      in: { type: 'slide-up', duration: seconds(0.8) },
      out: { type: 'fade', duration: seconds(0.5) },
    },
  },
  'lower-third': {
    text: {
      font: 'montserrat',
      size: 0.05,
      align: 'left',
      color: '#1c1200',
      box: '#ffb020',
      lineHeight: 1.3,
    },
    transform: { x: -0.24, y: 0.32 },
    animation: {
      in: { type: 'slide-right', duration: seconds(0.5) },
      out: { type: 'slide-left', duration: seconds(0.4) },
    },
  },
  caption: {
    text: {
      font: 'montserrat',
      size: 0.075,
      color: '#ffe14d',
      outline: { color: '#000000', width: 0.09 },
    },
    transform: { y: 0.22 },
    animation: { in: { type: 'scale', duration: seconds(0.2) } },
  },
  comic: {
    text: {
      font: 'bangers',
      weight: 400,
      size: 0.19,
      color: '#ffd21f',
      letterSpacing: 0.04,
      outline: { color: '#101010', width: 0.06 },
      shadow: { color: '#e0322b', opacity: 1, blur: 0, distance: 0.12, angle: 45 },
    },
    transform: { rotation: -5 },
    animation: {
      in: { type: 'scale', duration: seconds(0.35) },
      out: { type: 'scale', duration: seconds(0.25) },
    },
  },
  neon: {
    text: {
      font: 'pacifico',
      weight: 400,
      size: 0.15,
      color: '#fff0fb',
      shadow: { color: '#ff2bd1', opacity: 1, blur: 0.45, distance: 0, angle: 0 },
    },
    animation: {
      in: { type: 'fade', duration: seconds(0.4) },
      out: { type: 'fade', duration: seconds(0.4) },
    },
  },
  typewriter: {
    text: { font: 'jetbrains', weight: 400, size: 0.07, align: 'left', lineHeight: 1.4 },
    animation: { in: { type: 'type', duration: seconds(2) } },
  },
  handwritten: {
    text: { font: 'caveat', size: 0.16, shadow: SOFT_SHADOW },
    transform: { rotation: -3 },
    animation: {
      in: { type: 'type', duration: seconds(1.2) },
      out: { type: 'fade', duration: seconds(0.4) },
    },
  },
  label: {
    text: {
      font: 'archivo',
      size: 0.05,
      box: '#1c1c1c',
      boxOpacity: 0.75,
      boxRadius: 1,
      letterSpacing: 0.02,
    },
    transform: { y: -0.38 },
    animation: {
      in: { type: 'slide-down', duration: seconds(0.4) },
      out: { type: 'slide-up', duration: seconds(0.3) },
    },
  },
};

export const TEXT_PRESET_NAMES = Object.keys(TEXT_PRESETS) as TextPreset[];
