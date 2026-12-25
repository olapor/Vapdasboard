import type { TextStyle } from '@framecut/core';
import type { Size } from './geometry';
import { BOX_PADDING, breakLines, cssFont, LINE_HEIGHT, MAX_LINE_WIDTH } from './text-layout';

/**
 * El texto se mide siempre sobre este alto y después se escala: así, los saltos de línea son los
 * mismos en la vista previa y en una exportación de cualquier tamaño.
 */
const LAYOUT_HEIGHT = 1080;

/** Dibuja el texto, centrado, sobre un lienzo transparente del tamaño pedido. */
export function rasterizeText(style: TextStyle, { width, height }: Size): OffscreenCanvas {
  const canvas = new OffscreenCanvas(width, height);
  const context = canvas.getContext('2d');
  if (!context) throw new Error('Sin contexto 2D para dibujar texto');
  const scale = height / LAYOUT_HEIGHT;
  const layoutWidth = width / scale;
  const size = style.size * LAYOUT_HEIGHT;
  context.scale(scale, scale);
  context.font = cssFont(style, size);
  const measure = (text: string) => context.measureText(text).width;

  const lines = breakLines(style.content, layoutWidth * MAX_LINE_WIDTH, measure);
  const blockWidth = Math.max(...lines.map(measure));
  const blockHeight = lines.length * size * LINE_HEIGHT;
  const left = (layoutWidth - blockWidth) / 2;
  const top = (LAYOUT_HEIGHT - blockHeight) / 2;

  // Un texto más alto que la imagen se reduce hasta que cabe: es mejor que perder líneas.
  const fit = Math.min(1, LAYOUT_HEIGHT / (blockHeight + size * BOX_PADDING));
  context.translate(layoutWidth / 2, LAYOUT_HEIGHT / 2);
  context.scale(fit, fit);
  context.translate(-layoutWidth / 2, -LAYOUT_HEIGHT / 2);

  if (style.box !== null) {
    const padding = size * BOX_PADDING;
    context.fillStyle = style.box;
    context.fillRect(
      left - padding,
      top - padding / 2,
      blockWidth + padding * 2,
      blockHeight + padding,
    );
  }

  context.fillStyle = style.color;
  context.textAlign = style.align;
  const { fontBoundingBoxAscent: ascent, fontBoundingBoxDescent: descent } =
    context.measureText('');
  const baseline = (size * LINE_HEIGHT + ascent - descent) / 2;
  const x = { left, center: layoutWidth / 2, right: left + blockWidth }[style.align];
  lines.forEach((line, index) => {
    context.fillText(line, x, top + index * size * LINE_HEIGHT + baseline);
  });
  return canvas;
}
