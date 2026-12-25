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
      if (line !== '' && measure(candidate) > maxWidth) {
        lines.push(line);
        line = word;
      } else {
        line = candidate;
      }
    }
    return [...lines, line];
  });
}
