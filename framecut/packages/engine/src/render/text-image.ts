import { isKeyword } from '@framecut/core';
import type { ActiveHighlight, TextStyle } from '@framecut/core';
import type { Size } from './geometry';
import { layoutText, letterSpacing, shownText, TEXT_LAYOUT_HEIGHT } from './text-box';
import { countLetters, cssFont, firstLetters } from './text-layout';

/**
 * Dibuja el texto, centrado, sobre un lienzo transparente del tamaño pedido. Con `reveal` menor que 1
 * solo aparece esa parte de las letras, cada una en el sitio que ocupará al final. `highlight` distingue la palabra que suena.
 */
export function rasterizeText(
  style: TextStyle,
  { width, height }: Size,
  reveal = 1,
  highlight?: ActiveHighlight,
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
    reveal < 1 ? firstLetters(lines, Math.round(reveal * countLetters(shownText(style)))) : lines;
  const appearing = highlight?.type === 'appear' ? highlight.word : Infinity;
  let word = 0;
  // Con una palabra resaltada, cada línea se dibuja por palabras. Lo que se escribe de derecha a izquierda va
  // entero y sin resaltar: ahí, medir lo que hay delante no dice dónde empieza cada una.
  const rows = visible.map((line, index): Piece[] => {
    const x = left + (block.width - (widths[index] ?? 0)) * indent;
    const y = top + index * lineHeight + baseline;
    if (!highlight || RIGHT_TO_LEFT.test(style.content)) return [{ text: line, x, y }];
    return Array.from(line.matchAll(/\S+/g), ({ 0: text, index: at }) => ({
      text,
      x: x + context.measureText(line.slice(0, at)).width,
      y,
      word: word++,
    })).filter((piece) => piece.word <= appearing);
  });
  const marked = (piece: Piece) =>
    highlight !== undefined &&
    piece.word !== undefined &&
    (highlight.type === 'keywords'
      ? isKeyword(piece.text)
      : highlight.type === 'fill'
        ? piece.word <= highlight.word
        : piece.word === highlight.word);
  const drawLines = () => {
    for (const row of rows) {
      if (style.outline) for (const { text, x, y } of row) context.strokeText(text, x, y);
      for (const piece of row) {
        const colored = highlight && highlight.type !== 'box' && marked(piece);
        context.fillStyle = colored ? highlight.color : style.color;
        context.fillText(piece.text, piece.x, piece.y);
      }
    }
  };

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
  if (highlight?.type === 'box') {
    context.fillStyle = highlight.color;
    for (const { text, x, y } of rows.flat().filter(marked)) {
      const aside = size * WORD_BOX.side;
      const wide = context.measureText(text).width - letterSpacing(style) + aside * 2;
      const tall = (ascent + descent) * WORD_BOX.height;
      const above = y - ascent + (ascent + descent - tall) / 2;
      context.beginPath();
      context.roundRect(x - aside, above, wide, tall, size * WORD_BOX.radius);
      context.fill();
    }
  }
  drawLines();
  return canvas;
}

interface Piece {
  text: string;
  x: number;
  y: number;
  /** Puesto entre todas las del texto. Ausente si se dibuja la línea entera. */
  word?: number;
}

const RIGHT_TO_LEFT = /[\p{Script=Arabic}\p{Script=Hebrew}]/u;
/** Recuadro de la palabra que suena, en alturas de letra. El alto es una parte de lo que ocupa la línea. */
const WORD_BOX = { side: 0.14, height: 0.95, radius: 0.18 };

const byte = (fraction: number) =>
  Math.round(fraction * 255)
    .toString(16)
    .padStart(2, '0');
