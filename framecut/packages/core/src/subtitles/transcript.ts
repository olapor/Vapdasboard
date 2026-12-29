import { FLICKS_PER_SECOND } from '../time';
import type { Cue } from './parse';

/** Una palabra que ha oído el modelo, en segundos. Conserva el espacio que la separa de la anterior. */
export interface SpokenWord {
  start: number;
  end: number;
  text: string;
}

/**
 * Cuánto cabe en cada subtítulo: frases de dos líneas, las pocas palabras de los vídeos verticales, o ese
 * número de palabras como mucho.
 */
export const CAPTION_LENGTHS = ['phrases', 'short', '1', '2', '3', '5'] as const;
export type CaptionLength = (typeof CAPTION_LENGTHS)[number];

const LIMITS: Record<'phrases' | 'short', { characters: number; seconds: number }> = {
  phrases: { characters: 72, seconds: 6 },
  short: { characters: 20, seconds: 2 },
};
/** Un silencio así separa dos frases. */
const PAUSE = 0.6;
/** Lo que se retrocede, en segundos, para empezar un tramo. */
const LEAD = 0.2;
/** El texto se queda un poco más de lo que dura la voz, para que dé tiempo a leerlo. */
const LINGER = 0.4;

/** Whisper ha aprendido de subtítulos de películas: ante el ruido, escribe esto o firma como quien los hizo. */
const NOT_SPEECH = /^(?:\[.*\]|\(.*\)|\*.*\*|[♪♫\s.…-]*|.*amara\.org.*)$/isu;
/** Se escribe sin espacios: cada carácter puede empezar línea. */
const UNSPACED = /^[\p{Script=Han}\p{Script=Hiragana}\p{Script=Katakana}\p{Script=Thai}]/u;
const SENTENCE_END = /[.!?…。！？]["'»”)]*\s*$/u;
const CLAUSE_END = /[,;:、，]["'»”)]*\s*$/u;

/** El modelo a veces parte una palabra en dos: solo se separa donde hay un espacio. */
const startsWord = ({ text }: SpokenWord) => /^\s/.test(text) || UNSPACED.test(text);

/**
 * Separa lo que ya se puede dar por bueno en un tramo de `seconds`. Lo último, que puede estar cortado, se
 * deja para el siguiente: `next` dice dónde empieza.
 */
export function settleWords(
  words: readonly SpokenWord[],
  seconds: number,
  /** Detrás de este tramo no sigue hablando nadie. */
  complete: boolean,
): { settled: SpokenWord[]; next: number } {
  if (!complete) {
    const isBreak = (index: number) => {
      const word = words[index];
      const following = words[index + 1];
      return (
        word !== undefined &&
        following !== undefined &&
        startsWord(following) &&
        following.start >= seconds / 2 &&
        (SENTENCE_END.test(word.text) || following.start - word.end >= PAUSE / 2)
      );
    };
    let last = words.length - 2;
    while (last >= 0 && !isBreak(last)) last--;
    // Sin una pausa en la segunda mitad, se sacrifican las dos últimas palabras.
    if (last < 0) last = words.length - 3;
    const previous = words[last];
    const following = words[last + 1];
    if (previous && following && following.start >= seconds / 2) {
      // Un poco antes: un tramo que empieza a mitad de una palabra la pierde.
      const next = Math.max(previous.end, following.start - 0.5) - LEAD;
      return { settled: words.slice(0, last + 1), next: Math.min(seconds, next) };
    }
  }
  return { settled: [...words], next: seconds };
}

/** Por ese margen, un tramo puede empezar repitiendo el final de la última palabra del anterior. */
export function withoutEcho(words: readonly SpokenWord[], last: SpokenWord | undefined) {
  const [first] = words;
  const plain = (word: SpokenWord) => word.text.toLowerCase().replaceAll(/[^\p{L}\p{N}]/gu, '');
  const echo = first && last && first.start < 2 * LEAD && plain(first) === plain(last);
  return echo ? words.slice(1) : words;
}

/** El modelo se atasca a veces y repite lo mismo hasta llenar el tramo. Se queda con la primera vez. */
function withoutLoops(words: readonly SpokenWord[]): SpokenWord[] {
  const kept: SpokenWord[] = [];
  const same = (a: SpokenWord | undefined, b: SpokenWord | undefined) =>
    a !== undefined && b !== undefined && a.text.trim() === b.text.trim();
  for (let at = 0; at < words.length;) {
    let skipped = 0;
    let length = 1;
    for (; length <= 8 && skipped === 0; length++) {
      let run = 0;
      while (same(words[at + run], words[at + run + length])) run++;
      // Cinco veces seguidas; cuatro si es más de una palabra.
      const times = Math.floor(run / length) + 1;
      if (times >= (length === 1 ? 5 : 4)) skipped = times * length;
      if (skipped > 0) break;
    }
    kept.push(...words.slice(at, at + (skipped > 0 ? length : 1)));
    at += Math.max(1, skipped);
  }
  return kept;
}

const lengthOf = (words: readonly SpokenWord[]) =>
  words.reduce((sum, { text }) => sum + text.length, 0);

/** Parte en frases: por la puntuación y por los silencios. */
function sentences(words: readonly SpokenWord[]): SpokenWord[][] {
  const groups: SpokenWord[][] = [];
  for (const word of words) {
    const group = groups.at(-1);
    const previous = group?.at(-1);
    if (
      group &&
      previous &&
      !(
        startsWord(word) &&
        (SENTENCE_END.test(previous.text) || word.start - previous.end >= PAUSE)
      )
    ) {
      group.push(word);
    } else {
      groups.push([word]);
    }
  }
  return groups;
}

/** De tantas en tantas palabras. Una coma cierra el grupo, salvo que dejara una palabra sola. */
function byWords(sentence: readonly SpokenWord[], most: number): SpokenWord[][] {
  const pieces: SpokenWord[][] = [];
  let count = 0;
  for (const word of sentence) {
    const piece = pieces.at(-1);
    const paused = count > 1 && CLAUSE_END.test(piece?.at(-1)?.text ?? '');
    if (piece && !startsWord(word)) piece.push(word);
    else if (piece && count < most && !paused) {
      piece.push(word);
      count++;
    } else {
      pieces.push([word]);
      count = 1;
    }
  }
  return pieces;
}

/** Reparte una frase larga en trozos parecidos, mejor tras una coma: así no queda una palabra suelta. */
function balance(sentence: SpokenWord[], length: CaptionLength): SpokenWord[][] {
  if (length !== 'phrases' && length !== 'short') return byWords(sentence, Number(length));
  const { characters, seconds } = LIMITS[length];
  const duration = (sentence.at(-1)?.end ?? 0) - (sentence[0]?.start ?? 0);
  const total = lengthOf(sentence);
  const parts = Math.max(Math.ceil(total / characters), Math.ceil(duration / seconds));
  if (parts <= 1) return [sentence];
  const target = total / parts;
  const pieces: SpokenWord[][] = [[]];
  let left = total;
  for (const word of sentence) {
    const piece = pieces.at(-1) ?? [];
    const written = lengthOf(piece);
    const previous = piece.at(-1);
    const full = written + word.text.length / 2 > target;
    // Para lo que queda no merece la pena otro subtítulo.
    const ending = left < target * 0.3 && written + left <= characters * 1.15;
    left -= word.text.length;
    const paused = previous && written > target * 0.6 && CLAUSE_END.test(previous.text);
    if (previous && startsWord(word) && !ending && (full || paused)) pieces.push([word]);
    else piece.push(word);
  }
  return pieces;
}

/** Convierte lo que se ha oído, en segundos de la timeline, en subtítulos que da tiempo a leer. */
export function transcriptCues(heard: readonly SpokenWord[], length: CaptionLength): Cue[] {
  const groups = sentences(withoutLoops(heard))
    .filter((sentence) => !NOT_SPEECH.test(textOf(sentence)))
    .flatMap((sentence) => balance(sentence, length));
  const toFlicks = (seconds: number) => Math.round(seconds * FLICKS_PER_SECOND);
  return groups.flatMap((group, index) => {
    const [first] = group;
    const last = group.at(-1);
    if (!first || !last) return [];
    const next = groups[index + 1]?.[0]?.start ?? Infinity;
    return [
      {
        start: toFlicks(first.start),
        end: toFlicks(Math.max(last.end, Math.min(next, last.end + LINGER))),
        text: textOf(group),
        words: group
          .filter((word, position) => position === 0 || /^\s/.test(word.text))
          .map(({ start }) => toFlicks(start)),
      },
    ];
  });
}

const textOf = (words: readonly SpokenWord[]) =>
  words
    .map(({ text }) => text)
    .join('')
    .replaceAll(/\s+/g, ' ')
    .trim();
