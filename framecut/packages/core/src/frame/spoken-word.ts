import type { TextClip } from '../project/clip';
import type { ActiveHighlight, TextHighlight } from './graph';

/** Las palabras de un texto, separadas como las separa el motor al dibujarlas. */
export const textWords = (content: string): string[] => content.match(/\S+/g) ?? [];

/** Las que se deben leer aunque se lea deprisa: cifras y palabras largas. No entiende lo que se dice. */
export const isKeyword = (word: string): boolean =>
  /\p{N}|[€$£%]/u.test(word) || (word.match(/\p{L}/gu)?.length ?? 0) >= 7;

/** Palabra que suena en un instante de la timeline, o −1 si aún no ha empezado ninguna. */
export function activeHighlight(
  clip: Pick<TextClip, 'text' | 'words' | 'start' | 'duration'> & {
    highlight?: TextHighlight | undefined;
  },
  time: number,
): ActiveHighlight | undefined {
  const { highlight, words, start, duration } = clip;
  if (!highlight) return undefined;
  const written = textWords(clip.text.content);
  const elapsed = time - start;
  if (words?.length === written.length) {
    return { ...highlight, word: words.findLastIndex((begins) => begins <= elapsed) };
  }
  // Sin tiempos propios se reparte la duración: a palabra más larga, más tiempo.
  const lengths = written.map((word) => word.length + 1);
  const total = lengths.reduce((sum, length) => sum + length, 0);
  let left = (elapsed / duration) * total;
  const word = lengths.findIndex((length) => (left -= length) < 0);
  return { ...highlight, word: elapsed < 0 ? -1 : word === -1 ? written.length - 1 : word };
}
