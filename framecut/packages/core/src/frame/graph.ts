/**
 * Descripción de una imagen compuesta. Es la única entrada del compositor, tanto en la vista previa
 * como al exportar: por eso ambas coinciden. Todo llega ya interpolado; no contiene keyframes.
 */
export interface FrameGraph {
  width: number;
  height: number;
  background: string;
  /** De abajo arriba. */
  layers: FrameLayer[];
}

export type FrameLayer = ClipLayer | TransitionLayer;

export interface ClipLayer {
  kind: 'clip';
  clipId: string;
  source: LayerSource;
  transform: LayerTransform;
  color: ColorAdjustments;
  effects: LayerEffect[];
}

/** Dos clips contiguos mezclándose. `progress` va de 0 (solo `from`) a 1 (solo `to`). */
export interface TransitionLayer {
  kind: 'transition';
  type: TransitionType;
  progress: number;
  from: ClipLayer;
  to: ClipLayer;
}

export type TransitionType = 'dissolve' | 'dip-to-black' | 'wipe-left' | 'slide-left';

export type LayerSource =
  | { kind: 'video'; assetId: string; /** Instante del original, en flicks. */ time: number }
  | { kind: 'image'; assetId: string }
  | { kind: 'text'; text: TextStyle };

export interface TextStyle {
  content: string;
  font: 'archivo' | 'serif' | 'mono';
  weight: 400 | 700;
  /** Altura de letra como fracción del alto del proyecto: el texto no cambia al exportar a otro tamaño. */
  size: number;
  color: string;
  align: 'left' | 'center' | 'right';
  /** Color de la caja de fondo, o `null` sin caja. */
  box: string | null;
}

/**
 * Con `scale` 1, la imagen cabe entera en el proyecto conservando su proporción y centrada. `x` e `y`
 * desplazan el centro en fracciones del ancho y del alto.
 */
export interface LayerTransform {
  x: number;
  y: number;
  scale: number;
  /** Grados, en el sentido de las agujas del reloj. */
  rotation: number;
  /** De 0 a 1. */
  opacity: number;
}

/** Todos entre −1 y 1. Cero no cambia nada. */
export interface ColorAdjustments {
  exposure: number;
  contrast: number;
  saturation: number;
  temperature: number;
  tint: number;
}

export type LayerEffect =
  | { type: 'blur'; /** De 0 a 1. */ amount: number }
  | { type: 'vignette'; amount: number }
  | { type: 'grain'; amount: number }
  | { type: 'monochrome'; amount: number };

export const IDENTITY_TRANSFORM: LayerTransform = { x: 0, y: 0, scale: 1, rotation: 0, opacity: 1 };

export const NEUTRAL_COLOR: ColorAdjustments = {
  exposure: 0,
  contrast: 0,
  saturation: 0,
  temperature: 0,
  tint: 0,
};
