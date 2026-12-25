import type { TextStyle } from '@framecut/core';
import type { Size } from './geometry';
import { BOX_PADDING, breakLines, LINE_HEIGHT, MAX_LINE_WIDTH } from './text-layout';

/** Alto sobre el que se maqueta el texto. Debe ser el mismo que usa `rasterizeText`. */
export const TEXT_LAYOUT_HEIGHT = 1080;

/**
 * Lo que ocupa un texto, centrado en la imagen, en píxeles de un fotograma de tamaño `frame`. Hace las
 * mismas cuentas que `rasterizeText`. `measure` mide a `style.size × TEXT_LAYOUT_HEIGHT` píxeles de letra.
 */
export function textBlockSize(
  style: TextStyle,
  frame: Size,
  measure: (text: string) => number,
): Size {
  const scale = frame.height / TEXT_LAYOUT_HEIGHT;
  const size = style.size * TEXT_LAYOUT_HEIGHT;
  const lines = breakLines(style.content, (frame.width / scale) * MAX_LINE_WIDTH, measure);
  const height = lines.length * size * LINE_HEIGHT;
  const padding = style.box === null ? 0 : size * BOX_PADDING;
  const fit = Math.min(1, TEXT_LAYOUT_HEIGHT / (height + size * BOX_PADDING));
  return {
    // Un texto vacío también se tiene que poder tocar.
    width: Math.max(size / 2, Math.max(...lines.map(measure)) + padding * 2) * fit * scale,
    height: (height + padding) * fit * scale,
  };
}
