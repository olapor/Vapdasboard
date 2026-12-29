import type { Lut } from '../project/lut';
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
  framing: Framing;
  /** Color que se vuelve transparente, o `null` si no se quita ninguno. */
  chroma: ChromaKey | null;
  color: ColorAdjustments;
  curves: ToneCurves;
  /** Tabla de color y cuánto se nota, de 0 a 1. Se aplica tras el color y las curvas. */
  lut?: { table: Lut; amount: number } | undefined;
  effects: LayerEffect[];
  blend: BlendMode;
}

/** Cómo se mezcla una capa con lo que tiene debajo. */
export type BlendMode =
  | 'normal'
  | 'multiply'
  | 'darken'
  | 'color-burn'
  | 'screen'
  | 'lighten'
  | 'add'
  | 'color-dodge'
  | 'overlay'
  | 'soft-light'
  | 'hard-light'
  | 'difference';

/** Qué parte de la imagen se ve y cómo ocupa el proyecto antes de aplicarle la transformación. */
export interface Framing {
  /** `contain` la enseña entera, `cover` llena el proyecto recortando y `stretch` la deforma. */
  fit: 'contain' | 'cover' | 'stretch';
  /** Fracciones que se quitan por cada lado, tal como se ve la imagen ya volteada. */
  crop: Crop;
  flipX: boolean;
  flipY: boolean;
  /** Redondeo de las esquinas: 1 es el máximo, un círculo si la imagen es cuadrada. */
  radius: number;
}

export interface Crop {
  left: number;
  top: number;
  right: number;
  bottom: number;
}

/** Todo de 0 a 1, salvo el color. */
export interface ChromaKey {
  color: string;
  /** Cuánto puede parecerse un color al elegido sin desaparecer. */
  tolerance: number;
  softness: number;
  /** Supresión del reflejo de ese color en los bordes. */
  spill: number;
}

/** Curvas de tono. Una lista vacía deja el canal como está. */
export interface ToneCurves {
  master: CurvePoint[];
  red: CurvePoint[];
  green: CurvePoint[];
  blue: CurvePoint[];
}

/** De entrada a salida, de 0 a 1. */
export interface CurvePoint {
  x: number;
  y: number;
}

/** Dos clips contiguos mezclándose. `progress` va de 0 (solo `from`) a 1 (solo `to`). */
export interface TransitionLayer {
  kind: 'transition';
  type: TransitionType;
  progress: number;
  from: ClipLayer;
  to: ClipLayer;
}

export type TransitionType =
  | 'dissolve'
  | 'dip-to-black'
  | 'dip-to-white'
  | 'wipe-left'
  | 'wipe-right'
  | 'wipe-up'
  | 'wipe-down'
  | 'slide-left'
  | 'slide-right'
  | 'slide-up'
  | 'slide-down'
  | 'cover-left'
  | 'cover-right'
  | 'cover-up'
  | 'cover-down'
  | 'zoom'
  | 'circle'
  | 'clock';

export type LayerSource =
  | { kind: 'video'; assetId: string; /** Instante del original, en flicks. */ time: number }
  | { kind: 'image'; assetId: string }
  | {
      kind: 'text';
      text: TextStyle;
      /** Parte ya escrita, de 0 a 1. El resto ocupa su sitio sin verse. */
      reveal: number;
      highlight?: ActiveHighlight | undefined;
    };

/** Tipos de letra servidos con la aplicación, salvo `serif` y `mono`, que son los del sistema. */
export type TextFont =
  | 'archivo'
  | 'montserrat'
  | 'oswald'
  | 'anton'
  | 'bebas'
  | 'playfair'
  | 'dm-serif'
  | 'jetbrains'
  | 'caveat'
  | 'pacifico'
  | 'bangers'
  | 'marker'
  | 'serif'
  | 'mono';

export interface TextStyle {
  content: string;
  font: TextFont;
  weight: 400 | 700;
  italic: boolean;
  /** Se ve en mayúsculas, sin cambiar lo escrito. */
  caps?: boolean | undefined;
  /** Altura de letra como fracción del alto del proyecto: el texto no cambia al exportar a otro tamaño. */
  size: number;
  color: string;
  align: 'left' | 'center' | 'right';
  /** Color de la caja de fondo, o `null` sin caja. */
  box: string | null;
  boxOpacity: number;
  /** Redondeo de la caja, de 0 a 1. */
  boxRadius: number;
  /** Las medidas que siguen son fracciones de la altura de letra. */
  letterSpacing: number;
  /** Distancia entre líneas. */
  lineHeight: number;
  outline: { color: string; width: number } | null;
  shadow: TextShadow | null;
}

/**
 * Cómo se distingue la palabra que suena: con otro color, con un recuadro, coloreando todo lo dicho hasta
 * ella, o escribiendo solo lo ya dicho. `keywords` colorea siempre las palabras importantes.
 */
export interface TextHighlight {
  type: 'color' | 'box' | 'fill' | 'appear' | 'keywords';
  color: string;
}

export interface ActiveHighlight extends TextHighlight {
  /** Palabra que suena, contando desde cero, o −1 si aún no ha empezado ninguna. */
  word: number;
}

export interface TextShadow {
  color: string;
  opacity: number;
  blur: number;
  distance: number;
  /** Grados, en el sentido de las agujas del reloj. A 0 cae hacia la derecha. */
  angle: number;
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
  highlights: number;
  shadows: number;
}

export type LayerEffect =
  | { type: 'blur'; /** De 0 a 1. */ amount: number }
  | { type: 'vignette'; amount: number }
  | { type: 'grain'; amount: number }
  | { type: 'monochrome'; amount: number }
  | { type: 'sharpen'; amount: number }
  | { type: 'glow'; amount: number }
  | { type: 'pixelate'; amount: number }
  | { type: 'aberration'; amount: number }
  | { type: 'glitch'; amount: number }
  /** No cambia la capa: llena con una copia desenfocada lo que ella no cubre del proyecto. */
  | { type: 'backdrop'; amount: number };

export const IDENTITY_TRANSFORM: LayerTransform = { x: 0, y: 0, scale: 1, rotation: 0, opacity: 1 };

export const NEUTRAL_COLOR: ColorAdjustments = {
  exposure: 0,
  contrast: 0,
  saturation: 0,
  temperature: 0,
  tint: 0,
  highlights: 0,
  shadows: 0,
};

/** Funciones, y no constantes, porque contienen objetos que nadie debe compartir. */
export const neutralFraming = (): Framing => ({
  fit: 'contain',
  crop: { left: 0, top: 0, right: 0, bottom: 0 },
  flipX: false,
  flipY: false,
  radius: 0,
});

export const neutralCurves = (): ToneCurves => ({ master: [], red: [], green: [], blue: [] });
