import type { TextStyle } from '@framecut/core';

/** Parte del ancho del proyecto que puede ocupar una línea antes de saltar a la siguiente. */
export const MAX_LINE_WIDTH = 0.9;
/** Aire de la caja alrededor del texto, en alturas de letra. */
export const BOX_PADDING = 0.3;

/** Nombre con el que `fonts.css` declara cada tipo de letra. Los dos últimos son del sistema. */
export const FONT_FAMILIES: Record<TextStyle['font'], string> = {
  archivo: '"Archivo Variable", "Helvetica Neue", Arial, sans-serif',
  montserrat: '"Montserrat Variable", "Helvetica Neue", Arial, sans-serif',
  oswald: '"Oswald Variable", Impact, sans-serif',
  anton: 'Anton, Impact, sans-serif',
  bebas: '"Bebas Neue", Impact, sans-serif',
  playfair: '"Playfair Display Variable", Georgia, serif',
  'dm-serif': '"DM Serif Display", Georgia, serif',
  jetbrains: '"JetBrains Mono Variable", Menlo, Consolas, monospace',
  caveat: '"Caveat Variable", cursive',
  pacifico: 'Pacifico, cursive',
  bangers: 'Bangers, Impact, cursive',
  marker: '"Permanent Marker", cursive',
  serif: 'Georgia, "Times New Roman", "Liberation Serif", serif',
  mono: 'Menlo, Consolas, "Liberation Mono", monospace',
};

export const cssFont = (style: Pick<TextStyle, 'font' | 'weight' | 'italic'>, size: number) =>
  `${style.italic ? 'italic ' : ''}${style.weight} ${size}px ${FONT_FAMILIES[style.font]}`;

const segmenter = new Intl.Segmenter(undefined, { granularity: 'grapheme' });

const lettersOf = (text: string) => Array.from(segmenter.segment(text), ({ segment }) => segment);

/** Letras tal como se ven, sin contar los saltos de línea. */
export const countLetters = (text: string) => lettersOf(text.replaceAll(/[\r\n]/g, '')).length;

/** Las primeras letras de un grupo de líneas. Las que aún no se ven quedan vacías, en su sitio. */
export function firstLetters(lines: readonly string[], count: number): string[] {
  let left = count;
  return lines.map((line) => {
    const letters = lettersOf(line).slice(0, Math.max(0, left));
    left -= letters.length;
    return letters.join('');
  });
}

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
