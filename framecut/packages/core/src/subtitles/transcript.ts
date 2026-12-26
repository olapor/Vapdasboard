import { FLICKS_PER_SECOND } from '../time';
import type { Cue } from './parse';

/** Lo que dice el modelo de un tramo de sonido. En segundos desde el principio del tramo. */
export interface SpokenChunk {
  /** El final es `null` si la frase seguía cuando se acabó el tramo. */
  timestamp: readonly [number, number | null];
  text: string;
}

/** Dos líneas cómodas de leer. */
const MAX_CHARACTERS = 72;
const MAX_SECONDS = 6;

/** Lo que Whisper escribe cuando no hay voz: «[Música]», «(Aplausos)», «♪». */
const NOT_SPEECH = /^(?:\[.*\]|\(.*\)|\*.*\*|[♪♫\s.…-]*)$/su;

/**
 * Separa lo que ya se puede dar por bueno en un tramo de `seconds`. Una frase cortada por el final del tramo
 * se deja para el siguiente, que empieza donde empezaba ella: `next` dice dónde.
 */
export function settleChunks(
  chunks: readonly SpokenChunk[],
  seconds: number,
  /** Detrás de este tramo no sigue hablando nadie. */
  complete: boolean,
): { settled: SpokenChunk[]; next: number } {
  const last = chunks.at(-1);
  // Si la frase empieza con el tramo, repetirla no serviría de nada: es más larga que él.
  const cut = !complete && last && last.timestamp[0] >= 1 && chunks.length > 1;
  if (cut) return { settled: chunks.slice(0, -1), next: Math.min(seconds, last.timestamp[0]) };
  return { settled: [...chunks], next: seconds };
}

/** Trozos que no conviene partir. Sin espacios, como en chino o japonés, cada carácter es uno. */
const words = (text: string) =>
  text.split(/(?<=\s)/u).flatMap((word) => (word.length > MAX_CHARACTERS / 2 ? [...word] : [word]));

/** Reparte un texto en `parts` trozos parecidos, mejor tras un signo de puntuación. */
function split(text: string, parts: number): string[] {
  const target = text.length / parts;
  const pieces = [''];
  for (const word of words(text)) {
    const piece = pieces.at(-1) ?? '';
    const long = piece.length + word.trimEnd().length > Math.max(target * 1.15, 1);
    const paused = piece.length > target * 0.6 && /[.,;:!?…。、！？]\s*$/u.test(piece);
    if (piece !== '' && (long || paused)) pieces.push(word);
    else pieces[pieces.length - 1] = piece + word;
  }
  return pieces.map((piece) => piece.trim()).filter((piece) => piece !== '');
}

/**
 * Convierte lo que se ha oído, con sus tiempos ya en segundos de la timeline, en subtítulos que da tiempo a
 * leer. El modelo solo da los tiempos de cada frase: al partirla, se reparten según lo escrito.
 */
export function transcriptCues(chunks: readonly SpokenChunk[]): Cue[] {
  let repeated = 0;
  let previous = '';
  return chunks.flatMap(({ timestamp: [from, to], text: raw }) => {
    const text = raw.replaceAll(/\s+/g, ' ').trim();
    repeated = text === previous ? repeated + 1 : 0;
    previous = text;
    // A la tercera vez seguida no lo dice nadie: es el modelo, que se ha quedado atascado.
    if (NOT_SPEECH.test(text) || repeated > 1) return [];
    const seconds = Math.max(0.1, (to ?? from + 2) - from);
    const parts = Math.max(
      Math.ceil(text.length / MAX_CHARACTERS),
      Math.min(Math.ceil(seconds / MAX_SECONDS), Math.ceil(text.length / 12)),
    );
    const pieces = split(text, parts);
    const length = pieces.reduce((sum, piece) => sum + piece.length, 0);
    const at = (characters: number) =>
      Math.round((from + (seconds * characters) / length) * FLICKS_PER_SECOND);
    let read = 0;
    return pieces.map((piece): Cue => {
      const start = at(read);
      read += piece.length;
      return { start, end: at(read), text: piece };
    });
  });
}
