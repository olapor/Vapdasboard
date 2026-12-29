import { expect, it } from 'vitest';
import { FLICKS_PER_SECOND } from '../time';
import { subtitleClips } from './clips';
import { settleWords, transcriptCues, withoutEcho } from './transcript';
import type { SpokenWord } from './transcript';

/** Medio segundo por palabra. */
const say = (text: string, from = 0): SpokenWord[] =>
  text
    .split(' ')
    .map((word, i) => ({ start: from + i / 2, end: from + i / 2 + 0.5, text: ` ${word}` }));
const texts = (words: SpokenWord[]) => transcriptCues(words, 'phrases').map(({ text }) => text);

it('deja para el tramo siguiente la frase que puede estar cortada', () => {
  const words = say('a b c d. e f');
  expect(settleWords(words, 3, false)).toEqual({ settled: words.slice(0, 4), next: 1.8 });
  expect(settleWords(words, 3, true)).toEqual({ settled: words, next: 3 });
  // Sin pausas, solo las últimas palabras.
  const flowing = say('a b c d e f');
  expect(settleWords(flowing, 3, false)).toEqual({ settled: flowing.slice(0, 4), next: 1.8 });
});

it('no repite la palabra que cae entre dos tramos', () => {
  const words = say('Luz de día');
  const [last] = say('luz,');
  expect(withoutEcho(words, last)).toEqual(words.slice(1));
  expect(withoutEcho(words, words[2])).toEqual(words);
  expect(withoutEcho(say('luz', 1), last)).toHaveLength(1);
});

it('siempre avanza al menos medio tramo', () => {
  expect(settleWords([], 30, false).next).toBe(30);
  expect(settleWords(say('Una. dos'), 30, false).next).toBe(30);
});

it('parte por frases y silencios, y reparte las largas sin perder palabras', () => {
  expect(texts([...say('Hola. ¿Qué tal?'), ...say('bien', 5)])).toEqual([
    'Hola.',
    '¿Qué tal?',
    'bien',
  ]);
  const long =
    'el arco iris es un fenómeno óptico, que consiste en la aparición de un arco de luz multicolor en el cielo cuando los rayos atraviesan pequeñas gotas de agua';
  const cues = transcriptCues(say(long), 'phrases');
  expect(cues.length).toBeGreaterThan(2);
  expect(cues.map(({ text }) => text).join(' ')).toBe(long);
  for (const cue of cues) {
    expect(cue.text.length).toBeLessThanOrEqual(80);
    expect(cue.text.length).toBeGreaterThan(12);
    expect(cue.words).toHaveLength(cue.text.split(' ').length);
    expect(cue.words?.[0]).toBe(cue.start);
  }
  expect(cues.at(-1)?.end).toBe((long.split(' ').length / 2 + 0.4) * FLICKS_PER_SECOND);
  expect(transcriptCues(say(long), 'short').every(({ text }) => text.length <= 26)).toBe(true);
});

it('no deja una palabra suelta al final', () => {
  const text = 'they might spread the work out over the whole week a little more or less like this';
  const last = transcriptCues(say(text), 'phrases').at(-1);
  expect(last?.text.split(' ').length).toBeGreaterThan(1);
});

it('no separa lo que el modelo parte sin espacio', () => {
  const words = [...say('arco'), { start: 0.5, end: 1, text: '-iris' }, ...say('azul', 1)];
  const [cue] = transcriptCues(words, 'phrases');
  expect(cue?.text).toBe('arco-iris azul');
  expect(cue?.words).toEqual([0, FLICKS_PER_SECOND]);
});

it('parte también lo que se escribe sin espacios', () => {
  const words = [...'今日はとても天気がいいので散歩に行きました'.repeat(5)].map((text, i) => ({
    ...{ start: i / 5, end: (i + 1) / 5, text },
  }));
  const cues = transcriptCues(words, 'phrases');
  expect(cues.length).toBeGreaterThan(2);
  expect(cues.map(({ text }) => text).join('')).toBe(words.map(({ text }) => text).join(''));
});

it('descarta lo que no es voz y los atascos del modelo', () => {
  expect(texts([...say('[Música]'), ...say('♪', 3), ...say('Sí.', 6)])).toEqual(['Sí.']);
  expect(texts(say('Subtítulos por la comunidad de Amara.org'))).toEqual([]);
  expect(texts(say('la luz de luz de luz de luz de luz de día'))).toEqual(['la luz de', 'día']);
  expect(texts(say('no no no'))).toEqual(['no no no']);
  expect(texts(say('no no no no no no ya'))).toEqual(['no', 'ya']);
});

it('guarda en cada clip cuándo empieza cada palabra, desde su inicio', () => {
  const rate = { num: 25, den: 1 };
  const [clip] = subtitleClips(transcriptCues(say('hola a todos', 2), 'phrases'), rate, () => 'c');
  expect(clip?.words).toEqual([0, 0.5, 1].map((time) => time * FLICKS_PER_SECOND));
});

it('de tantas en tantas palabras, sin mezclar frases', () => {
  const words = say('Hoy vamos a ver, por fin, cómo se hace. Luego otra.');
  const by = (length: '1' | '2' | '3' | '5') =>
    transcriptCues(words, length).map(({ text }) => text);
  expect(by('1')).toHaveLength(11);
  expect(by('3')).toEqual(['Hoy vamos a', 'ver, por fin,', 'cómo se hace.', 'Luego otra.']);
  expect(by('5')).toEqual(['Hoy vamos a ver,', 'por fin,', 'cómo se hace.', 'Luego otra.']);
});
