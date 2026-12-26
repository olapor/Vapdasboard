import type { TextStyle } from '@framecut/core';
import type { Size } from './geometry';
import { layoutText, letterSpacing, TEXT_LAYOUT_HEIGHT } from './text-box';
import { countLetters, cssFont, firstLetters } from './text-layout';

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
  const scale = height / TEXT_LAYOUT_HEIGHT;
  const layoutWidth = width / scale;
  context.scale(scale, scale);
  context.font = cssFont(style, style.size * TEXT_LAYOUT_HEIGHT);
  context.letterSpacing = `${letterSpacing(style)}px`;
  const block = layoutText(style, { width, height }, (text) => context.measureText(text).width);
  const { size, lineHeight, lines, widths, padding, fit } = block;
  const left = (layoutWidth - block.width) / 2;
  const top = (TEXT_LAYOUT_HEIGHT - block.height) / 2;

  context.translate(layoutWidth / 2, TEXT_LAYOUT_HEIGHT / 2);
  context.scale(fit, fit);
  context.translate(-layoutWidth / 2, -TEXT_LAYOUT_HEIGHT / 2);

  if (style.box !== null) {
    const box = { width: block.width + padding * 2, height: block.height + padding };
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
      const x = left + (block.width - (widths[index] ?? 0)) * indent;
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
