import type { TextStyle } from '@framecut/core';
import { cssFont, letterSpacing, TEXT_LAYOUT_HEIGHT, textBlockSize } from '@framecut/engine';
import type { Size } from '@framecut/engine';

let context: CanvasRenderingContext2D | null | undefined;
/** Los estilos no se modifican nunca: uno distinto es otro objeto. */
let cache = new WeakMap<TextStyle, { frame: string; size: Size }>();

/** Las medidas tomadas antes de cargar la letra son de otra. */
export const forgetTextSizes = () => {
  cache = new WeakMap();
};

/** Lo que ocupa un texto a escala 1, en píxeles del proyecto. */
export function measureText(style: TextStyle, frame: Size): Size {
  const key = `${frame.width}x${frame.height}`;
  const known = cache.get(style);
  if (known?.frame === key) return known.size;
  context ??= document.createElement('canvas').getContext('2d');
  if (!context) return frame;
  const canvas = context;
  canvas.font = cssFont(style, style.size * TEXT_LAYOUT_HEIGHT);
  if (!document.fonts.check(canvas.font, style.content)) {
    // La página solo descarga una letra si la usa. Al llegar se avisa, y se vuelve a medir.
    document.fonts.load(canvas.font, style.content).catch(console.error);
  }
  canvas.letterSpacing = `${letterSpacing(style)}px`;
  const size = textBlockSize(style, frame, (text) => canvas.measureText(text).width);
  cache.set(style, { frame: key, size });
  return size;
}
