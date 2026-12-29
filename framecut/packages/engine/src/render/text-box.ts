import type { TextStyle } from '@framecut/core';
import type { Size } from './geometry';
import { BOX_PADDING, breakLines, MAX_LINE_WIDTH } from './text-layout';

/**
 * El texto se maqueta siempre sobre este alto y después se escala: así, los saltos de línea son los
 * mismos en la vista previa y en una exportación de cualquier tamaño.
 */
export const TEXT_LAYOUT_HEIGHT = 1080;

export interface TextBlock {
  /** Alto de la letra. Todo va en píxeles de un fotograma de `TEXT_LAYOUT_HEIGHT` líneas. */
  size: number;
  lineHeight: number;
  lines: string[];
  widths: number[];
  /** Sin la caja. */
  width: number;
  height: number;
  /** Aire a cada lado de la caja; por arriba y por abajo, la mitad. */
  padding: number;
  /** Un texto más alto que la imagen se reduce hasta que cabe: es mejor que perder líneas. */
  fit: number;
}

export const letterSpacing = (style: TextStyle) =>
  style.size * TEXT_LAYOUT_HEIGHT * style.letterSpacing;

/** Lo que se lee, con las mayúsculas del estilo. */
export const shownText = ({ content, caps }: TextStyle): string =>
  caps ? content.toLocaleUpperCase() : content;

/** `measure` mide con la letra a `style.size × TEXT_LAYOUT_HEIGHT` píxeles y su espaciado puesto. */
export function layoutText(
  style: TextStyle,
  frame: Size,
  measure: (text: string) => number,
): TextBlock {
  const size = style.size * TEXT_LAYOUT_HEIGHT;
  const lineHeight = size * style.lineHeight;
  const spacing = letterSpacing(style);
  // El navegador añade el espaciado también tras la última letra, donde no se ve.
  const visible = (text: string) => (text === '' ? 0 : Math.max(0, measure(text) - spacing));
  const layoutWidth = (frame.width * TEXT_LAYOUT_HEIGHT) / frame.height;
  const lines = breakLines(shownText(style), layoutWidth * MAX_LINE_WIDTH, visible);
  const widths = lines.map(visible);
  const height = lines.length * lineHeight;
  const padding = size * BOX_PADDING;
  return {
    size,
    lineHeight,
    lines,
    widths,
    width: Math.max(...widths),
    height,
    padding,
    fit: Math.min(1, TEXT_LAYOUT_HEIGHT / (height + padding)),
  };
}

/** Lo que ocupa un texto, centrado en la imagen, en píxeles de un fotograma de tamaño `frame`. */
export function textBlockSize(
  style: TextStyle,
  frame: Size,
  measure: (text: string) => number,
): Size {
  const block = layoutText(style, frame, measure);
  const padding = style.box === null ? 0 : block.padding;
  const scale = (block.fit * frame.height) / TEXT_LAYOUT_HEIGHT;
  return {
    // Un texto vacío también se tiene que poder tocar.
    width: Math.max(block.size / 2, block.width + padding * 2) * scale,
    height: (block.height + padding) * scale,
  };
}
