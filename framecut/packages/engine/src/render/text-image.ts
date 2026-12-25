import type { TextStyle } from '@framecut/core';
import type { Size } from './geometry';
import {
  BOX_PADDING,
  breakLines,
  countLetters,
  cssFont,
  firstLetters,
  MAX_LINE_WIDTH,
} from './text-layout';

/**
 * El texto se mide siempre sobre este alto y después se escala: así, los saltos de línea son los
 * mismos en la vista previa y en una exportación de cualquier tamaño.
 */
const LAYOUT_HEIGHT = 1080;

/**
 * Dibuja el texto, centrado, sobre un lienzo transparente del tamaño pedido. Con `reveal` menor que 1
 * solo aparece esa parte de las letras, cada una en el sitio que ocupará al final.
 */
export function rasterizeText(
  style: TextStyle,
  { width, height }: Size,
  reveal = 1,
): OffscreenCanvas {
  const canvas = new OffscreenCanvas(width, height);
  const context = canvas.getContext('2d');
  if (!context) throw new Error('Sin contexto 2D para dibujar texto');
  const scale = height / LAYOUT_HEIGHT;
  const layoutWidth = width / scale;
  const size = style.size * LAYOUT_HEIGHT;
  const lineHeight = size * style.lineHeight;
  const spacing = size * style.letterSpacing;
  context.scale(scale, scale);
  context.font = cssFont(style, size);
  context.letterSpacing = `${spacing}px`;
  // El navegador añade el espaciado también tras la última letra, donde no se ve.
  const measure = (text: string) =>
    text === '' ? 0 : Math.max(0, context.measureText(text).width - spacing);

  const lines = breakLines(style.content, layoutWidth * MAX_LINE_WIDTH, measure);
  const widths = lines.map(measure);
  const blockWidth = Math.max(...widths);
  const blockHeight = lines.length * lineHeight;
  const left = (layoutWidth - blockWidth) / 2;
  const top = (LAYOUT_HEIGHT - blockHeight) / 2;

  // Un texto más alto que la imagen se reduce hasta que cabe: es mejor que perder líneas.
  const fit = Math.min(1, LAYOUT_HEIGHT / (blockHeight + size * BOX_PADDING));
  context.translate(layoutWidth / 2, LAYOUT_HEIGHT / 2);
  context.scale(fit, fit);
  context.translate(-layoutWidth / 2, -LAYOUT_HEIGHT / 2);

  if (style.box !== null) {
    const padding = size * BOX_PADDING;
    const box = { width: blockWidth + padding * 2, height: blockHeight + padding };
    const radius = (style.boxRadius * Math.min(box.width, box.height)) / 2;
    context.fillStyle = style.box;
    context.globalAlpha = style.boxOpacity;
    context.beginPath();
    context.roundRect(left - padding, top - padding / 2, box.width, box.height, radius);
    context.fill();
    context.globalAlpha = 1;
  }

  const { fontBoundingBoxAscent: ascent, fontBoundingBoxDescent: descent } =
    context.measureText('');
  const baseline = (lineHeight + ascent - descent) / 2;
  const indent = { left: 0, center: 0.5, right: 1 }[style.align];
  const visible =
    reveal < 1 ? firstLetters(lines, Math.round(reveal * countLetters(style.content))) : lines;
  const drawLines = () => {
    visible.forEach((line, index) => {
      const x = left + (blockWidth - (widths[index] ?? 0)) * indent;
      const y = top + index * lineHeight + baseline;
      if (style.outline) context.strokeText(line, x, y);
      context.fillText(line, x, y);
    });
  };

  context.fillStyle = style.color;
  if (style.outline) {
    context.strokeStyle = style.outline.color;
    // La mitad del trazo queda tapada por la letra.
    context.lineWidth = style.outline.width * size * 2;
    context.lineJoin = 'round';
  }
  if (style.shadow) {
    // Primero todas las sombras: si no, la de una línea caería sobre las letras de la anterior.
    const { color, opacity, blur, distance, angle } = style.shadow;
    const pixels = size * fit * scale; // Las sombras no siguen la escala del lienzo.
    const direction = (angle * Math.PI) / 180;
    context.shadowColor = color + byte(opacity);
    context.shadowBlur = blur * pixels;
    context.shadowOffsetX = Math.cos(direction) * distance * pixels;
    context.shadowOffsetY = Math.sin(direction) * distance * pixels;
    drawLines();
    context.shadowColor = 'transparent';
  }
  drawLines();
  return canvas;
}

const byte = (fraction: number) =>
  Math.round(fraction * 255)
    .toString(16)
    .padStart(2, '0');
