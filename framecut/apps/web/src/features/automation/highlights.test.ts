import { expect, test } from 'vitest';
import { FLICKS_PER_SECOND as S } from '@framecut/core';
import type { SpokenWord } from '@framecut/core';
import { cutVideo, placeWords } from './build';
import type { VideoAsset } from './build';
import { headlineOf, planHighlights } from './highlights';

const video = (seconds: number): VideoAsset => ({
  ...{ id: 'v', name: 'podcast.mp4', bytes: 1000, kind: 'video', duration: seconds * S },
  ...{ width: 1920, height: 1080, averageFrameRate: 30, videoCodec: 'avc' },
  audio: { codec: 'aac', channels: 2, sampleRate: 48000 },
});
/** Dos palabras y media por segundo, pegadas una a otra como las da el modelo. */
const say = (text: string): SpokenWord[] =>
  text
    .trim()
    .split(/\s+/)
    .map((word, index) => ({ start: index * 0.4, end: index * 0.4 + 0.4, text: ` ${word}` }));

const FLAT = `Entonces estuvimos hablando un rato con la gente que había allí por la mañana. Y eso fue
  más o menos lo que pasó durante toda la visita al local. Pues bueno, luego seguimos andando por la calle
  hasta que llegamos al coche. Como decía, la reunión fue larga y salimos bastante cansados de allí. `;
const HOOK = `¿Sabes cuánto dinero pierdes cada mes por no mirar tus facturas? Yo perdía 40 euros al mes
  y no me daba cuenta. Llamé a la compañía, pedí la tarifa nueva y en diez minutos estaba cambiado. Si tienes
  un contrato antiguo, llama hoy, porque nadie te va a avisar. `;
const TRICK = `El error más común al abrir un negocio es gastar antes de vender. Tú no necesitas un local
  bonito, necesitas tres clientes que paguen. Nosotros empezamos con 200 euros y una mesa prestada, pero el
  primer mes ya teníamos cinco encargos. `;

const TEXT = FLAT + HOOK + FLAT + FLAT + TRICK + FLAT;
const words = say(TEXT);
const cut = cutVideo(video(Math.ceil(words.length * 0.4) + 1), undefined, false);
const options = { seconds: 30, amount: 3, language: 'es' } as const;
const heardIn = ({ start, end }: { start: number; end: number }, heard = words) =>
  heard
    .filter((word) => word.start * S >= start && word.start * S < end)
    .map(({ text }) => text)
    .join('')
    .trim();

test('elige lo que se entiende solo, con frases enteras y en el orden del vídeo', () => {
  const moments = planHighlights(cut, words, options) ?? [];
  expect(moments).toHaveLength(3);
  const texts = moments.map((range) => heardIn(range));
  expect(texts.some((text) => text.startsWith('¿Sabes cuánto dinero'))).toBe(true);
  expect(texts.some((text) => text.startsWith('El error más común'))).toBe(true);
  moments.forEach(({ start, end }, index) => {
    expect((end - start) / S).toBeLessThanOrEqual(30);
    expect((end - start) / S).toBeGreaterThan(10);
    expect(start).toBeGreaterThanOrEqual(moments[index - 1]?.end ?? 0);
    expect(texts[index]).toMatch(/[.?]$/);
    expect(texts[index]).toMatch(/^[¿A-Z]/);
  });
});

test('con dos, los dos buenos, y nunca más de los que caben', () => {
  const two = planHighlights(cut, words, { ...options, amount: 2 }) ?? [];
  expect(two.map((range) => heardIn(range).slice(0, 8))).toEqual(['¿Sabes c', 'El error']);
  const many = planHighlights(cut, words, { ...options, amount: 50 }) ?? [];
  many.slice(1).forEach(({ start }, index) => {
    expect(start).toBeGreaterThanOrEqual(many[index]?.end ?? 0);
  });
});

test('evita los silencios largos', () => {
  // La misma parte buena, primero con pausas de dos segundos entre frases y después seguida.
  let time = 0;
  const slow = say(HOOK).map((word) => {
    const placed = { ...word, start: time, end: time + 0.4 };
    time += /[.?]$/.test(word.text) ? 2.4 : 0.4;
    return placed;
  });
  const after = (list: readonly SpokenWord[], from: number) =>
    list.map((word) => ({ ...word, start: word.start + from, end: word.end + from }));
  const heard = [...slow, ...after(say(FLAT + HOOK + FLAT), time)];
  const long = cutVideo(video(Math.ceil(heard.at(-1)?.end ?? 0) + 1), undefined, false);
  const [best] = planHighlights(long, heard, { ...options, amount: 1 }) ?? [];
  expect((best?.start ?? 0) / S).toBeGreaterThan(time);
});

test('en inglés usa sus propias pistas, y en otros idiomas las que valen para todos', () => {
  const flat = `So we walked around for a while and then we came back to the office again. And that was
    pretty much the whole morning for the people in the group. Well, the meeting went on for a long time after
    lunch as usual. `;
  const good = `Why do most people quit the gym in February? You start with six days a week, but your body
    needs rest. Pick three days, keep them short, and you will still be there in summer. Nobody regrets the
    workout they finished. `;
  const heard = say(flat + good + flat + flat);
  const english = cutVideo(video(Math.ceil(heard.length * 0.4) + 1), undefined, false);
  const pick = (language: 'en' | 'de') => {
    const [best] = planHighlights(english, heard, { ...options, amount: 1, language }) ?? [];
    return best && heardIn(best, heard);
  };
  expect(pick('en')).toMatch(/^Why do most people/);
  expect(pick('de')).toMatch(/^Why do most people/);
});

test('sin material para elegir no decide nada', () => {
  expect(planHighlights(cut, [], options)).toBeUndefined();
  expect(
    planHighlights(cut, say('Hola. Esto es corto. Nada más. Adiós.'), options),
  ).toBeUndefined();
  // Una sola frase interminable: no hay por dónde cortar.
  const endless = say('palabra '.repeat(300));
  expect(planHighlights(cut, endless, options)).toBeUndefined();
  // El vídeo ya cabe entero.
  expect(planHighlights(cutVideo(video(25), undefined, false), words, options)).toBeUndefined();
});

test('explica la nota, y lo bueno puntúa más que lo plano', () => {
  const moments = planHighlights(cut, words, { ...options, amount: 6 }) ?? [];
  const find = (start: string) => moments.find((range) => heardIn(range).startsWith(start));
  const hook = find('¿Sabes cuánto dinero');
  expect(hook?.reasons).toEqual(expect.arrayContaining(['question', 'numbers', 'ending']));
  const flat = moments.filter((range) => /^(Entonces|Y eso|Pues|Como)/.test(heardIn(range)));
  for (const { score } of flat) expect(score).toBeLessThan(hook?.score ?? 0);
  for (const { score } of moments) {
    expect(score).toBeGreaterThanOrEqual(0);
    expect(score).toBeLessThanOrEqual(100);
  }
});

test('un momento que suena mucho más fuerte sube, también con silencios quitados antes', () => {
  const perSecond = 10;
  const total = Math.ceil(words.length * 0.4) + 11;
  // Diez segundos callados al principio, y un grito en la segunda parte plana.
  const later = words.map((word) => ({ ...word, start: word.start + 10, end: word.end + 10 }));
  const shout = 10 + (FLAT + HOOK).split(/\s+/).length * 0.4 + 5;
  const peaks = Uint8Array.from({ length: total * perSecond }, (_, index) => {
    const second = index / perSecond;
    if (second < 10) return 0;
    return second > shout && second < shout + 3 ? 250 : 60;
  });
  const levels = { peaks, perSecond };
  const trimmed = cutVideo(video(total), levels, true);
  const heard = placeWords(trimmed, later);
  const loud = (used?: typeof levels) =>
    (planHighlights(trimmed, heard, { ...options, amount: 6, levels: used }) ?? []).filter(
      ({ reasons }) => reasons.includes('loud'),
    );
  expect(loud()).toEqual([]);
  const [moment] = loud(levels);
  const at = (shout + 1 - (trimmed.segments[0]?.sourceIn ?? 0) / S) * S;
  expect(moment?.start).toBeLessThan(at);
  expect(moment?.end).toBeGreaterThan(at);
});

test('busca los momentos que hablan de algo, en cualquier forma de la palabra', () => {
  const about = planHighlights(cut, words, { ...options, amount: 3, about: 'clientes y negocios' });
  expect(about?.length).toBeGreaterThan(0);
  for (const moment of about ?? []) {
    expect(moment.reasons).toContain('topic');
    expect(heardIn(moment)).toMatch(/negocio|cliente/);
  }
  // Si de eso no se habla, los mejores del vídeo, y se nota en que ninguno lo dice.
  const none = planHighlights(cut, words, { ...options, about: 'baloncesto' }) ?? [];
  expect(none).toEqual(planHighlights(cut, words, options));
});

test('añade contexto antes, empezando en una palabra y sin pisar el momento anterior', () => {
  const plain = planHighlights(cut, words, options) ?? [];
  const led = planHighlights(cut, words, { ...options, lead: 5 }) ?? [];
  expect(led).toHaveLength(plain.length);
  led.forEach((moment, index) => {
    const { start = 0, end } = plain[index] ?? {};
    expect(moment.end).toBe(end);
    expect(moment.start).toBeLessThanOrEqual(start);
    expect(moment.start).toBeGreaterThanOrEqual(led[index - 1]?.end ?? 0);
    expect((start - moment.start) / S).toBeLessThan(5.6);
  });
  expect(led.some(({ start }, index) => start < (plain[index]?.start ?? 0))).toBe(true);
});

test('aconseja sobre lo que flojea', () => {
  const all = planHighlights(cut, words, { ...options, amount: 8 }) ?? [];
  const hook = all.find((moment) => heardIn(moment).startsWith('¿Sabes'));
  expect(hook?.advice).not.toContain('opening');
  expect(all.some(({ advice }) => advice.includes('opening'))).toBe(true);
});

test('la primera frase sirve de titular si es corta', () => {
  expect(headlineOf('El error más común es gastar. Tú no.')).toBe('El error más común es gastar');
  expect(headlineOf('¿Sabes cuánto pierdes? Yo sí.')).toBe('¿Sabes cuánto pierdes?');
  expect(headlineOf(`${'palabra '.repeat(20)}fin.`)).toBe('');
  expect(headlineOf('')).toBe('');
});
