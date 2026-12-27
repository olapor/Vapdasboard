import { textWords } from '../frame/spoken-word';

const plain = (word: string) =>
  word
    .normalize('NFD')
    .replaceAll(/[^\p{L}\p{N}]/gu, '')
    .toLowerCase();

/**
 * Si los tiempos de las palabras de un texto siguen valiendo para otro. No basta con que haya las mismas:
 * al juntar dos y partir otra, las de en medio cambian de sitio aunque el total coincida.
 */
export function sameWordPlaces(before: string, after: string, timed: number): boolean {
  const from = textWords(before).map(plain);
  const to = textWords(after).map(plain);
  if (from.length !== timed || to.length !== timed) return false;
  return to.every(
    (word, index) => word === from[index] || (word !== from[index - 1] && word !== from[index + 1]),
  );
}
