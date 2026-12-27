import { secondsToFlicks } from '@framecut/core';
import type { SpokenWord, TimeRange } from '@framecut/core';

/** Lo que puede durar un intento, y el hueco hasta que se vuelve a empezar. En segundos. */
const MAX_ATTEMPT = 20;
const MAX_GAP = 12;
/** Pausa que separa dos frases y pausa que delata que alguien se ha parado a mitad. */
const PHRASE_GAP = 0.3;
const BREAK_GAP = 0.6;

const FILLERS = new Set(['eh', 'ehh', 'em', 'mm', 'mmm', 'um', 'uh', 'uhm', 'hmm', 'ah']);
/** Palabras cortas que el modelo confunde y que no cambian lo que se dice. */
const SMALL = new Set(
  'el la los las un una lo de del a al en the an of in on at to que y and'.split(' '),
);
/** Cambiar un número es decir otra cosa: «son dos euros», «son tres euros». */
const NUMBERS = new Set(
  (
    'uno dos tres cuatro cinco seis siete ocho nueve diez once doce trece catorce quince veinte ' +
    'treinta cuarenta cincuenta sesenta setenta ochenta noventa cien mil primero primera segundo ' +
    'segunda tercero tercera cuarto cuarta quinto quinta one two three four five six seven eight ' +
    'nine ten eleven twelve twenty thirty forty fifty sixty seventy eighty ninety hundred ' +
    'thousand first second third fourth fifth'
  ).split(' '),
);
/** Lo que dice quien se corrige. Solo cuenta si va suelto: «te levantas otra vez» no es una corrección. */
const CORRECTION =
  /^(no )?(perdon|perdona|perdonad|espera|esperad|otra vez|de nuevo|(lo )?repito|repetimos|vuelvo a empezar|empiezo (otra vez|de nuevo)|me he (equivocado|liado|trabado)|me equivoque|sorry|wait|start over|let me (start|try|say)|one more time|scratch that|i messed up)\b/;

const TERMINAL = /[.!?。！？]["'»”)]*\s*$/u;
const UNFINISHED = /(\.{2,}|…|[-–—])["'»”)]*\s*$/u;
const PUNCTUATED = /[.,;:!?…。，！？–—-]["'»”)]*\s*$/u;

/** Sin tildes, mayúsculas ni signos. Vacía si no queda nada que comparar. */
export const normalizeWord = (text: string): string =>
  text
    .normalize('NFD')
    .replace(/\p{Diacritic}/gu, '')
    .toLowerCase()
    .replace(/[^\p{L}\p{N}]/gu, '');

interface Token {
  /** Su sitio en la transcripción. */
  index: number;
  text: string;
}

function distance(a: string, b: string): number {
  let previous = Array.from({ length: b.length + 1 }, (_, index) => index);
  for (let i = 1; i <= a.length; i++) {
    const row = [i];
    for (let j = 1; j <= b.length; j++) {
      const change = (previous[j - 1] ?? 0) + (a[i - 1] === b[j - 1] ? 0 : 1);
      row.push(Math.min(change, (previous[j] ?? 0) + 1, (row[j - 1] ?? 0) + 1));
    }
    previous = row;
  }
  return previous[b.length] ?? 0;
}

const isNumber = (text: string) => NUMBERS.has(text) || /\p{N}/u.test(text);

/** La misma palabra mal oída. «Chico» y «chica» no lo son: puede ser una comparación. */
function misheard(a: string, b: string): boolean {
  if (isNumber(a) || isNumber(b)) return false;
  if (SMALL.has(a) && SMALL.has(b)) return true;
  if (Math.min(a.length, b.length) < 5 || Math.abs(a.length - b.length) > 1) return false;
  const gender = /[oa]s?$/;
  if (gender.test(a) && gender.test(b) && a.replace(gender, '') === b.replace(gender, '')) {
    return false;
  }
  return distance(a, b) <= 1;
}

interface Alignment {
  /** Palabras del intento que se repiten, seguidas desde el principio. */
  used: number;
  /** Las mismas, contadas en el intento siguiente. */
  next: number;
  exact: number;
  /** Mal oídas, y cambiadas por otra. */
  similar: number;
  changed: number;
}

/** Compara un intento con lo que viene después, palabra a palabra, saltando alguna equivocada. */
function align(attempt: readonly Token[], next: readonly Token[]): Alignment {
  const result: Alignment = { used: 0, next: 0, exact: 0, similar: 0, changed: 0 };
  let i = 0;
  let j = 0;
  const same = (a: number, b: number) =>
    attempt[a] !== undefined && attempt[a].text === next[b]?.text;
  for (;;) {
    const a = attempt[i];
    const b = next[j];
    if (!a || !b) return result;
    if (a.text === b.text) result.exact++;
    else if (misheard(a.text, b.text)) result.similar++;
    else {
      // Un error suelto: después se retoma la misma frase, con dos palabras iguales al menos.
      const resumes = (x: number, y: number) => same(x, y) && same(x + 1, y + 1);
      const errors = result.changed + 1;
      if (i === 0 || errors > Math.floor(result.exact / 4)) return result;
      if (resumes(i + 1, j + 1) && !isNumber(a.text) && !isNumber(b.text)) result.changed++;
      else if (resumes(i + 1, j) && SMALL.has(a.text)) {
        result.similar++;
        i++;
        continue;
      } else if (resumes(i, j + 1) && SMALL.has(b.text)) {
        result.similar++;
        j++;
        continue;
      } else return result;
    }
    result.used = ++i;
    result.next = ++j;
  }
}

/**
 * Busca frases que se dejan a medias o se repiten y devuelve lo que sobra del original, para quedarse solo
 * con la última toma. Ante la duda no corta: es peor perder algo bueno que dejar un tropiezo.
 */
export function findRetakes(words: readonly SpokenWord[]): TimeRange[] {
  const tokens = words.flatMap(({ text }, index): Token[] => {
    const normal = normalizeWord(text);
    return normal === '' || FILLERS.has(normal) ? [] : [{ index, text: normal }];
  });
  const wordOf = ({ index }: Token) => words[index] as SpokenWord;
  /** Whisper mete a menudo la pausa dentro de la palabra de antes: lo que dura de más también cuenta. */
  const gapAfter = (from: Token, to: Token) => {
    const { start, end, text } = wordOf(from);
    const stretched = Math.max(0, end - start - (0.6 + 0.08 * text.trim().length));
    return Math.max(0, wordOf(to).start - end) + stretched;
  };
  // Si el modelo no ha puntuado, que falte un punto no quiere decir que la frase esté a medias.
  const terminals = words.filter(({ text }) => TERMINAL.test(text)).length;
  const punctuated = terminals * 40 >= words.length;

  const isRetake = (kept: readonly Token[], from: number, next: readonly Token[]): boolean => {
    const attempt = kept.slice(from);
    const first = attempt[0];
    const last = attempt.at(-1);
    const restart = next[0];
    if (!first || !last || !restart) return false;
    const gap = gapAfter(last, restart);
    if (gap > MAX_GAP) return false;
    const { used, next: reached, exact, similar, changed } = align(attempt, next);
    if (used < 3) return false;
    const repeated = attempt.slice(0, used);
    const letters = repeated.reduce((sum, { text }) => sum + text.length, 0);
    // «Muy, muy, muy» no es una frase, y en chino o japonés cada palabra es una sola letra.
    if (letters < 9 || new Set(repeated.map(({ text }) => text)).size < 3) return false;

    const before = kept[from - 1];
    const startsPhrase =
      !before || PUNCTUATED.test(wordOf(before).text) || gapAfter(before, first) >= PHRASE_GAP;
    const tail = attempt.slice(used);
    const ending = wordOf(last).text;
    const unfinished = UNFINISHED.test(ending);
    const broken = unfinished || (punctuated && !PUNCTUATED.test(ending) && gap >= BREAK_GAP);
    const corrected = tail.some((token, index) => {
      const previous = attempt[used + index - 1];
      if (tail.length - index > 7 || !previous) return false;
      const alone =
        PUNCTUATED.test(wordOf(previous).text) || gapAfter(previous, token) >= PHRASE_GAP;
      const said = tail.slice(index).map(({ text }) => text);
      const phrase = alone && CORRECTION.exec(said.join(' '))?.[0];
      if (!phrase) return false;
      // Y que acabe ahí: «Espera dos minutos» es parte de la receta.
      const end = tail[index + phrase.split(' ').length - 1];
      const following = tail[index + phrase.split(' ').length] ?? restart;
      return (
        end !== undefined &&
        (following === restart ||
          PUNCTUATED.test(wordOf(end).text) ||
          gapAfter(end, following) >= PHRASE_GAP)
      );
    });
    if (corrected) return startsPhrase && exact >= 3 && tail.length <= 14;

    const allowed = Math.floor(used / 6);
    if (similar > allowed + (broken ? 1 : 0)) return false;
    if (changed > 0 && !(broken && changed === 1 && exact >= 5)) return false;

    // Una palabra a medias («ense…») cuenta como repetida.
    const cutOff = tail[0];
    const partial =
      tail.length === 1 &&
      cutOff !== undefined &&
      cutOff.text.length >= 2 &&
      broken &&
      next[reached]?.text.startsWith(cutOff.text) === true;
    if (tail.length > 0 && !partial) {
      // Se ha equivocado al final: solo si de verdad se ha parado ahí.
      return startsPhrase && broken && similar === 0 && exact >= 5 && tail.length <= 2;
    }

    const lastRepeated = next[reached - 1];
    const goesOn = partial || (lastRepeated && !TERMINAL.test(wordOf(lastRepeated).text));
    if (goesOn) {
      // Todo lo que se quita se vuelve a decir.
      if (used === 3) return startsPhrase && broken;
      return broken || (startsPhrase && (used >= 5 || gap >= PHRASE_GAP));
    }
    // La frase entera dos veces. Si es corta puede ser énfasis: «Esto es importante. Esto es importante.»
    return startsPhrase && used >= 6 && (used >= 8 || gap >= BREAK_GAP);
  };

  const kept: Token[] = [];
  const removed = new Set<number>();
  tokens.forEach((token, position) => {
    const next = tokens.slice(position, position + 90);
    // Al quitar un intento puede quedar al lado otro anterior de la misma frase.
    for (let found = true; found;) {
      found = false;
      const last = kept.at(-1);
      if (!last) break;
      const starts = PUNCTUATED.test(wordOf(last).text) || gapAfter(last, token) >= PHRASE_GAP;
      if (!starts) break;
      for (let from = kept.length - 3; from >= 0; from--) {
        const first = kept[from];
        if (!first || wordOf(last).end - wordOf(first).start > MAX_ATTEMPT) break;
        if (first.text !== token.text || !isRetake(kept, from, next)) continue;
        for (let index = first.index; index < token.index; index++) removed.add(index);
        kept.length = from;
        found = true;
        break;
      }
    }
    kept.push(token);
  });

  const ranges: TimeRange[] = [];
  for (let index = 0; index < words.length; index++) {
    if (!removed.has(index)) continue;
    const first = words[index] as SpokenWord;
    const before = words[index - 1];
    while (removed.has(index + 1)) index++;
    const last = words[index] as SpokenWord;
    const after = words[index + 1];
    // Los tiempos son aproximados: se deja algo de aire, sin pasar de la mitad del hueco.
    const lead = before ? Math.max(0, first.start - before.end) / 2 : first.start;
    const start = first.start - Math.min(0.1, lead);
    const end = after
      ? after.start - Math.min(0.2, Math.max(0, after.start - last.end) / 2)
      : last.end;
    if (end > start) ranges.push({ start: secondsToFlicks(start), end: secondsToFlicks(end) });
  }
  return ranges;
}
