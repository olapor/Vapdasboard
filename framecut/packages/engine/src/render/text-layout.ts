import type { TextStyle } from '@framecut/core';

/** Parte del ancho del proyecto que puede ocupar una línea antes de saltar a la siguiente. */
export const MAX_LINE_WIDTH = 0.9;
export const LINE_HEIGHT = 1.2;
/** Aire de la caja alrededor del texto, en alturas de letra. */
export const BOX_PADDING = 0.3;

const FAMILIES: Record<TextStyle['font'], string> = {
  archivo: '"Archivo Variable", "Helvetica Neue", Arial, sans-serif',
  serif: 'Georgia, "Times New Roman", "Liberation Serif", serif',
  mono: 'Menlo, Consolas, "Liberation Mono", monospace',
};

export const cssFont = (style: Pick<TextStyle, 'font' | 'weight'>, size: number) =>
  `${style.weight} ${size}px ${FAMILIES[style.font]}`;

const segmenter = new Intl.Segmenter(undefined, { granularity: 'grapheme' });

/** Parte una palabra que no cabe en una línea, como una dirección web o una frase en japonés. */
function breakWord(word: string, maxWidth: number, measure: (text: string) => number): string[] {
  const pieces: string[] = [];
  let piece = '';
  for (const { segment } of segmenter.segment(word)) {
    if (piece !== '' && measure(piece + segment) > maxWidth) {
      pieces.push(piece);
      piece = segment;
    } else {
      piece += segment;
    }
  }
  return [...pieces, piece];
}

/** Reparte el texto en líneas: respeta los saltos escritos y parte por palabras lo que no cabe. */
export function breakLines(
  content: string,
  maxWidth: number,
  measure: (text: string) => number,
): string[] {
  return content.split(/\r\n|\r|\n/).flatMap((paragraph) => {
    const lines: string[] = [];
    let line = '';
    for (const word of paragraph.split(' ')) {
      const candidate = line === '' ? word : `${line} ${word}`;
      if (measure(candidate) <= maxWidth) {
        line = candidate;
        continue;
      }
      if (line !== '') lines.push(line);
      const pieces = breakWord(word, maxWidth, measure);
      lines.push(...pieces.slice(0, -1));
      line = pieces.at(-1) ?? '';
    }
    return [...lines, line];
  });
}
