import { FLICKS_PER_SECOND, frameDuration } from '@framecut/core';
import type { Levels, SpokenWord, TimeRange } from '@framecut/core';
import type { Cut } from './build';
import type { Recipe } from './recipe';
import { normalizeWord } from './retakes';

/** Con menos no hay de dónde elegir. */
const MIN_WORDS = 40;
const MIN_SENTENCES = 4;
/** Una pausa así separa frases aunque el modelo no haya puesto el punto. */
const SENTENCE_GAP = 0.8;

const ENDS = /[.!?…。！？؟।]["'»”)]*\s*$/u;
const ASKS = /[?？؟]["'»”)]*\s*$/u;
const ABBREVIATION = /^\s*(sr|sra|dr|dra|mr|mrs|ms|vs|etc|ej)\.$/i;

/** Por qué se propone un momento. */
export type Reason =
  'topic' | 'question' | 'hook' | 'numbers' | 'contrast' | 'pace' | 'loud' | 'ending';

/** Qué se le puede mejorar. */
export type Advice = 'opening' | 'slow' | 'filler' | 'unfinished';

export interface Moment extends TimeRange {
  /** De 0 a 100, para compararlo con los demás del mismo vídeo. No predice visitas. */
  score: number;
  reasons: Reason[];
  advice: Advice[];
}

interface Cues {
  /** Empieza con fuerza. */
  opener: RegExp;
  /** Empieza apoyándose en lo que se acaba de decir. */
  dependent: RegExp;
  /** Empieza con un nexo: suele poder entenderse, pero no es lo mejor. */
  linked: RegExp;
  /** Saludos, despedidas y «suscríbete»: no dicen nada por sí solos. */
  routine: RegExp;
  contrast: RegExp;
  you: RegExp;
  numbers: RegExp;
  filler: RegExp;
}

/** Sobre el texto sin tildes, signos ni mayúsculas. */
const SPANISH: Cues = {
  opener:
    /^(nadie|nunca|jamas|deja de|dejad de|el (mayor |gran )?(error|truco|secreto|problema)|la (verdad|clave|razon)|lo (mas importante|que nadie|peor|mejor)|esto es lo que|si (quieres|tienes|te|eres|alguna vez)|imagina|sabias|te (voy a|has)|hay (un|una|dos|tres|cuatro|cinco)|(dos|tres|cuatro|cinco) (cosas|trucos|errores|formas|pasos|razones|consejos)|por que|como (se|puedes|hacer|conseguir)|cuando (tenia|empece)|un dia|mucha gente|todo el mundo)\b/,
  dependent:
    /^(entonces|y (eso|esto|entonces|por eso|ademas|luego|tambien|ya|es que)|eso|esa|ese|esos|esas|como (decia|deciamos|he dicho|os decia|te decia|comentaba)|asi que|por eso|por lo tanto|o sea|es decir|tambien|ademas|porque|igual que antes|lo mismo|aqui (tambien|igual)|en ese caso|vale|bueno|pues)\b/,
  linked: /^(y|o|ni|pero|aunque|sino|que|luego|despues|el cual|la cual)\b/,
  routine:
    /\b(suscribete|suscribiros|suscribios|dale a like|dale al like|bienvenidos|bienvenidas|hasta la proxima|nos vemos en el|activa la campanita|link en la descripcion|enlace en la descripcion)\b/,
  contrast:
    /\b(pero|sin embargo|en cambio|en realidad|en vez de|en lugar de|aunque|no es|al contrario|mientras que|sino)\b/g,
  you: /\b(tu|tus|ti|te|contigo|usted|ustedes|vosotros|os|vuestro|vuestra|puedes|tienes|quieres|sabes|necesitas|haces)\b/g,
  numbers:
    /\b(dos|tres|cuatro|cinco|seis|siete|ocho|nueve|diez|quince|veinte|treinta|cuarenta|cincuenta|cien|cientos|mil|miles|millon|millones|mitad|doble|triple)\b/g,
  filler: /\b(eh|em|mmm|o sea|en plan|digamos|bueno|pues|vale|es como que|no se|como que|y tal)\b/g,
};
const ENGLISH: Cues = {
  opener:
    /^(nobody|no one|never|stop|the (biggest |real )?(mistake|trick|secret|problem|truth|reason|key)|here is|heres|this is (how|why|what)|if you|imagine|did you|have you|you (need|are|should|can)|there (is|are) (one|two|three|four|five)|(two|three|four|five) (things|tricks|mistakes|ways|steps|reasons|tips)|why|how to|what if|most people|everyone|when i (was|started)|one day)\b/,
  dependent:
    /^(so|then|and (that|this|then|so|also)|that|thats|those|because|as i (said|was saying|mentioned)|like i said|which|also|anyway|therefore|well|okay|ok|same thing|in that case|i mean)\b/,
  linked: /^(and|or|but|although|though|after that)\b/,
  routine:
    /\b(subscribe|hit the like|smash the like|like button|welcome back|welcome to|see you (in the )?next|link in the description|notification bell)\b/,
  contrast:
    /\b(but|however|instead|actually|although|whereas|on the other hand|rather than|not because)\b/g,
  you: /\b(you|your|yours|youre|youll|youve|yourself)\b/g,
  numbers:
    /\b(two|three|four|five|six|seven|eight|nine|ten|fifteen|twenty|thirty|forty|fifty|hundred|hundreds|thousand|thousands|million|millions|half|double|triple)\b/g,
  filler: /\b(uh|um|uhm|you know|i mean|kind of|sort of|basically|like i said|i guess)\b/g,
};
const CUES: Partial<Record<Recipe['language'], Cues>> = { es: SPANISH, en: ENGLISH };

interface Sentence {
  /** Primera y última palabra, incluidas. */
  first: number;
  last: number;
  /** Termina con su signo, no solo en una pausa. */
  closed: boolean;
  asks: boolean;
  text: string;
}

function sentencesOf(words: readonly SpokenWord[]): Sentence[] {
  const sentences: Sentence[] = [];
  let first = 0;
  words.forEach((word, index) => {
    const next = words[index + 1];
    const closed = ENDS.test(word.text) && !ABBREVIATION.test(word.text);
    if (next && !closed && next.start - word.end < SENTENCE_GAP) return;
    const text = words
      .slice(first, index + 1)
      .map((said) => normalizeWord(said.text))
      .filter(Boolean)
      .join(' ');
    sentences.push({ first, last: index, closed, asks: ASKS.test(word.text), text });
    first = index + 1;
  });
  return sentences;
}

const clamp = (value: number, low: number, high: number) => Math.min(high, Math.max(low, value));
const count = (text: string, pattern: RegExp | undefined) =>
  pattern ? (text.match(pattern)?.length ?? 0) : 0;

/** Cuánto de lo que se busca aparece en un texto, de 0 a 1. Vale otra forma de la palabra: «factura», «facturas». */
export function topicOf(about: string): (text: string) => number {
  const all = about.split(/\s+/).map(normalizeWord).filter(Boolean);
  const long = all.filter((word) => word.length >= 4 || /\d/.test(word));
  const roots = [...new Set((long.length > 0 ? long : all).map(root))];
  return (text) => {
    if (roots.length === 0) return 0;
    const said = new Set(text.split(' ').map(root));
    return roots.filter((word) => said.has(word)).length / roots.length;
  };
}
const root = (word: string) => word.replace(/(es|s|as|os|a|o|e)$/, '').slice(0, 7);

/** La primera frase, si es corta como para ir de titular. */
export function headlineOf(text: string): string {
  const [first = ''] = text.trim().split(/(?<=[.!?…。！？])\s/u);
  const plain = first.replace(/[.…。]+$/u, '');
  return plain.length >= 8 && plain.length <= 70 ? plain : '';
}

/** Lo que se tiene en cuenta de un trozo. Cada punto se puede explicar: no predice cuánto se verá. */
function score(
  words: readonly SpokenWord[],
  sentences: readonly Sentence[],
  { seconds, usualPace, cues }: { seconds: number; usualPace: number; cues: Cues | undefined },
): { points: number; reasons: Reason[]; advice: Advice[] } | undefined {
  const [opening] = sentences;
  const ending = sentences.at(-1);
  const from = opening && words[opening.first];
  const to = ending && words[ending.last];
  if (!opening || !ending || !from || !to) return undefined;
  const length = Math.max(1, to.end - from.start);
  const text = sentences.map((sentence) => sentence.text).join(' ');
  const total = text.split(' ').length;
  let points = 0;
  const reasons: Reason[] = [];
  const advice: Advice[] = [];
  const add = (value: number, reason: Reason) => {
    points += value;
    reasons.push(reason);
  };

  // Cómo empieza.
  if (opening.asks) add(3, 'question');
  if (cues?.opener.test(opening.text)) add(2.5, 'hook');
  if (cues?.dependent.test(opening.text)) points -= 3;
  else if (cues?.linked.test(opening.text)) points -= 1.5;
  if (!opening.asks && cues && !cues.opener.test(opening.text)) advice.push('opening');
  if (count(opening.text, cues?.you) > 0) points += 0.5;
  if (/\p{N}/u.test(opening.text) || count(opening.text, cues?.numbers) > 0) points += 0.5;

  // Qué se dice.
  const numbers = (text.match(/\p{N}+/gu)?.length ?? 0) + count(text, cues?.numbers);
  if (numbers > 0) add(Math.min(1.5, numbers * 0.5), 'numbers');
  const contrast = count(text, cues?.contrast);
  if (contrast > 0) add(Math.min(1, contrast * 0.5), 'contrast');
  points += Math.min(1, (count(text, cues?.you) / total) * 15);
  const filler = Math.min(2, (count(text, cues?.filler) / total) * 20);
  points -= filler;
  if (filler >= 1) advice.push('filler');
  if (cues?.routine.test(text)) points -= 2;

  // Cómo suena: ritmo comparado con el resto del vídeo, y silencios largos.
  const pace = clamp((total / length / usualPace - 1) * 2, -1, 1);
  if (pace >= 0.3) add(pace, 'pace');
  else points += pace;
  let silence = 0;
  for (let index = opening.first; index < ending.last; index++) {
    const gap = (words[index + 1]?.start ?? 0) - (words[index]?.end ?? 0);
    silence += Math.max(0, gap - 0.7);
  }
  points -= Math.min(3, silence * 0.5);
  if (silence >= 2 || pace <= -0.4) advice.push('slow');

  // Cómo acaba: una pregunta al final deja sin la respuesta.
  if (ending.closed && !ending.asks) add(1, 'ending');
  else advice.push('unfinished');
  if (ending.asks) points -= 1.5;
  points += 1.5 * Math.min(1, length / (seconds * 0.6));
  return { points, reasons, advice };
}

/** Lo fuerte que suena cada segundo del montaje, comparado con lo normal en ese vídeo. */
function loudness({ segments, duration }: Cut, levels: Levels | undefined): number[] {
  if (!levels) return [];
  const { peaks, perSecond } = levels;
  const seconds = Array.from({ length: Math.ceil(duration / FLICKS_PER_SECOND) }, () => 0);
  for (const { start, end, sourceIn } of segments) {
    const first = Math.floor((sourceIn / FLICKS_PER_SECOND) * perSecond);
    const amount = Math.floor(((end - start) / FLICKS_PER_SECOND) * perSecond);
    for (let index = 0; index < amount; index++) {
      const at = Math.floor(start / FLICKS_PER_SECOND + index / perSecond);
      seconds[at] = (seconds[at] ?? 0) + (peaks[first + index] ?? 0);
    }
  }
  const usual = [...seconds].sort((a, b) => a - b)[Math.floor(seconds.length / 2)] ?? 0;
  return usual > 0 ? seconds.map((level) => level / usual) : [];
}

const toScore = (points: number) => Math.round(clamp(40 + points * 4, 0, 100));

/**
 * Elige hasta `amount` trozos que se entiendan solos, de `seconds` como mucho, en el orden del vídeo. Sin
 * suficiente transcripción devuelve `undefined`, y toca repartir el vídeo en partes seguidas.
 */
export function planHighlights(
  cut: Cut,
  words: readonly SpokenWord[],
  options: {
    seconds: number;
    amount: number;
    language: Recipe['language'];
    levels?: Levels | undefined;
    /** De qué tienen que hablar. Si de eso no se dice nada, se elige como si no se hubiera pedido. */
    about?: string;
    /** Segundos de antes que se añaden a cada uno. */
    lead?: number;
  },
): Moment[] | undefined {
  const { duration, rate } = cut;
  const { seconds, amount, language, levels, about = '', lead = 0 } = options;
  if (duration <= seconds * FLICKS_PER_SECOND || words.length < MIN_WORDS) return undefined;
  const sentences = sentencesOf(words);
  if (sentences.length < MIN_SENTENCES) return undefined;

  const total = duration / FLICKS_PER_SECOND;
  const frame = frameDuration(rate);
  /** Entre dos palabras. Si se pisan, justo donde empieza la segunda, para no perderla. */
  const middle = (index: number) => {
    const before = words[index - 1];
    const after = words[index];
    if (!before) return 0;
    if (!after) return total;
    return after.start <= before.end ? after.start : (before.end + after.start) / 2;
  };
  // Hacia abajo, los dos: así dos trozos seguidos nunca se pisan y la primera palabra queda dentro.
  const snap = (time: number) => Math.floor((time * FLICKS_PER_SECOND) / frame) * frame;
  const rangeOf = (first: Sentence, last: Sentence): TimeRange => {
    const opens = words[first.first]?.start ?? 0;
    const closes = words[last.last]?.end ?? total;
    return {
      start: snap(Math.max(0, middle(first.first), opens - 0.2)),
      end: Math.min(duration, snap(Math.min(middle(last.last + 1), closes + 0.4))),
    };
  };

  const spoken = words.reduce((sum, { start, end }) => sum + Math.max(0, end - start), 0);
  const usualPace = words.length / Math.max(1, spoken);
  const shortest = Math.min(15, seconds * 0.35) * FLICKS_PER_SECOND;
  const longest = seconds * FLICKS_PER_SECOND;
  const context = { seconds, usualPace, cues: CUES[language] };
  const loud = loudness(cut, levels);
  /** Risas, gritos o reacciones: un segundo que suena bastante más que el resto. */
  const burst = ({ start, end }: TimeRange) =>
    Math.max(
      0,
      ...loud.slice(Math.floor(start / FLICKS_PER_SECOND), Math.ceil(end / FLICKS_PER_SECOND)),
    );
  const topic = topicOf(about);
  type Candidate = { range: TimeRange; points: number; reasons: Reason[]; advice: Advice[] };
  const candidates: Candidate[] = [];
  sentences.forEach((first, from) => {
    for (let to = from; to < sentences.length; to++) {
      const last = sentences[to];
      if (!last) break;
      const range = rangeOf(first, last);
      const length = range.end - range.start;
      if (length > longest) break;
      if (length < shortest) continue;
      const said = sentences.slice(from, to + 1);
      const scored = score(words, said, context);
      if (!scored) continue;
      const match = topic(said.map(({ text }) => text).join(' '));
      const strength = clamp((burst(range) - 1.4) * 2.5, 0, 1.5);
      candidates.push({
        range,
        points: scored.points + strength + match * 6,
        reasons: [
          ...(match > 0 ? (['topic'] as const) : []),
          ...scored.reasons,
          ...(strength >= 0.5 ? (['loud'] as const) : []),
        ],
        advice: scored.advice,
      });
    }
  });

  const onTopic = candidates.filter(({ reasons }) => reasons.includes('topic'));
  const pool = onTopic.length > 0 ? onTopic : candidates;
  const chosen: Moment[] = [];
  // Con los mismos puntos, primero lo que se dice antes: `sort` conserva el orden.
  for (const { range, points, reasons, advice } of pool.sort((a, b) => b.points - a.points)) {
    if (chosen.length === amount) break;
    if (chosen.every(({ start, end }) => range.end <= start || range.start >= end)) {
      chosen.push({ ...range, score: toScore(points), reasons, advice });
    }
  }
  if (chosen.length === 0) return undefined;
  chosen.sort((a, b) => a.start - b.start);
  if (lead === 0) return chosen;
  // Lo de antes empieza en una palabra, y no pisa el momento anterior.
  return chosen.map((moment, index) => {
    const from = moment.start / FLICKS_PER_SECOND - lead;
    const first = words.findIndex(({ start }) => start >= from);
    const opens = snap(Math.max(0, middle(first), (words[first]?.start ?? 0) - 0.2));
    const start = Math.max(chosen[index - 1]?.end ?? 0, Math.min(moment.start, opens));
    return { ...moment, start };
  });
}
