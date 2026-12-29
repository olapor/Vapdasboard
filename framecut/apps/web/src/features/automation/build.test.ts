import { expect, test } from 'vitest';
import {
  audioSegments,
  FLICKS_PER_SECOND as S,
  parseProjectDocument,
  projectDuration,
} from '@framecut/core';
import type { SpokenWord } from '@framecut/core';
import { buildPart, cutVideo, placeWords, planParts } from './build';
import type { VideoAsset } from './build';
import { cutsBySpeech, needsSpeech, PRESET_IDS, PRESETS, presetOf, recipeSchema } from './recipe';
import type { Recipe } from './recipe';

const video = (seconds: number, extra: Partial<VideoAsset> = {}): VideoAsset => ({
  ...{ id: 'v', name: 'charla.mp4', bytes: 1000, kind: 'video', duration: seconds * S },
  ...{ width: 1920, height: 1080, averageFrameRate: 59.94, videoCodec: 'avc' },
  audio: { codec: 'aac', channels: 2, sampleRate: 48000 },
  ...extra,
});
/** Cien muestras por segundo: suena en los tramos indicados. */
const levels = (seconds: number, loud: [number, number][]) => ({
  perSecond: 100,
  peaks: Uint8Array.from({ length: seconds * 100 }, (_, index) =>
    loud.some(([from, to]) => index >= from * 100 && index < to * 100) ? 128 : 0,
  ),
});
const recipe = (changes: Partial<Recipe> = {}): Recipe => ({
  ...PRESETS.resize,
  ...{ title: '', handle: '', color: '', about: '', language: 'es', precise: false },
  ...changes,
});
const part = { words: [], music: undefined, name: 'Prueba', label: undefined };

test('quita los silencios, une lo que queda y no pasa de 30 fps', () => {
  const cut = cutVideo(
    video(10),
    levels(10, [
      [1, 3],
      [6, 9],
    ]),
    true,
  );
  expect(cut.rate).toEqual({ num: 30000, den: 1001 });
  expect(cut.segments).toHaveLength(2);
  expect(cut.segments[1]?.start).toBe(cut.segments[0]?.end);
  expect(cut.duration / S).toBeCloseTo(5.8, 0);
  const document = buildPart(cut, {
    ...part,
    recipe: recipe({ fit: 'cover', punchIn: true }),
    range: { start: 0, end: cut.duration },
  });
  expect(parseProjectDocument(document).ok).toBe(true);
  expect(projectDuration(document)).toBe(cut.duration);
  const clips = document.tracks.flatMap((track) => track.clips);
  expect(clips.map(({ transform }) => transform.scale)).toEqual([1, 1.12]);
});

test('cada palabra acaba donde suena en el montaje', () => {
  const cut = cutVideo(
    video(10),
    levels(10, [
      [1, 3],
      [6, 9],
    ]),
    true,
  );
  const [first, second] = placeWords(cut, [
    { start: 1, end: 1.4, text: ' Hola' },
    { start: 6, end: 6.4, text: ' mundo' },
  ]);
  // Quedan dos décimas de aire a cada lado de lo que suena.
  expect(first?.start).toBeCloseTo(0.2, 1);
  expect(second?.start).toBeCloseTo(2.6, 1);
  expect(placeWords(cut, [{ start: 4.4, end: 4.6, text: ' ruido' }])).toEqual([]);
});

test('un vídeo mudo o entero en silencio se queda como está', () => {
  expect(cutVideo(video(5), undefined, true).segments).toHaveLength(1);
  const silent = cutVideo(video(5), levels(5, []), true);
  expect(silent.segments).toHaveLength(1);
  expect(silent.duration / S).toBeCloseTo(5, 1);
});

test('las partes caben en el máximo, cubren todo y cortan al acabar una frase', () => {
  const cut = cutVideo(video(200), undefined, false);
  const words: SpokenWord[] = Array.from({ length: 200 }, (_, index) => ({
    ...{ start: index, end: index + 0.8 },
    text: index % 9 === 8 ? ' fin.' : ' palabra',
  }));
  const parts = planParts(cut, 60, words);
  expect(parts[0]?.start).toBe(0);
  expect(parts.at(-1)?.end).toBe(cut.duration);
  parts.forEach(({ start, end }, index) => {
    expect((end - start) / S).toBeLessThanOrEqual(60);
    expect((end - start) / S).toBeGreaterThan(15);
    if (index === 0) return;
    expect(start).toBe(parts[index - 1]?.end);
    // Entre el final de una frase y la palabra siguiente.
    expect(Math.round(start / S) % 9).toBe(0);
  });
  expect(planParts(cut, undefined, words)).toHaveLength(1);
});

test('entero sobre fondo: el sonido suena una vez, con música, título y subtítulos', () => {
  const cut = cutVideo(video(50), levels(50, [[0, 50]]), true);
  const music = { ...video(20), id: 'm', kind: 'audio' as const };
  const { id, name, bytes, kind, duration, audio } = music;
  if (!audio) throw new Error();
  const document = buildPart(cut, {
    ...{ name: 'Prueba', label: 'Parte 2', music: { id, name, bytes, kind, duration, audio } },
    recipe: recipe({ captions: 'viral', title: 'Mira esto', handle: '@yo', music: 'cine' }),
    words: [
      { start: 2, end: 2.5, text: ' antes' },
      { start: 21, end: 21.5, text: ' Hola' },
      { start: 21.6, end: 22, text: ' mundo.' },
    ],
    range: { start: 20 * S, end: 50 * S },
  });
  expect(parseProjectDocument(document).ok).toBe(true);
  expect(document.settings).toMatchObject({ width: 1080, height: 1920 });
  expect(projectDuration(document)).toBe(30 * S);
  const heard = audioSegments(document).filter(({ gain }) => gain.some(({ value }) => value > 0));
  expect(heard.filter(({ assetId }) => assetId === 'v')).toHaveLength(1);
  expect(heard.filter(({ assetId }) => assetId === 'm')).toHaveLength(2);
  const texts = document.tracks
    .flatMap((track) => track.clips)
    .flatMap((clip) => (clip.kind === 'text' ? [clip.text.content] : []));
  expect(texts).toEqual(['Hola mundo.', 'Mira esto\nParte 2', '@yo']);
});

test('reconoce una plantilla aunque se cambien sus textos', () => {
  expect(presetOf(recipe({ title: 'Otro' }))).toBe('resize');
  expect(presetOf(recipe({ split: '30' }))).toBeUndefined();
});

test('quita las tomas falladas, coloca lo demás y no deja respiros sueltos', () => {
  const heard = [
    { start: 1, end: 1.4, text: ' Mal' },
    { start: 4, end: 4.4, text: ' Bien' },
  ];
  const removed = [{ start: 0.9 * S, end: 3.8 * S }];
  const cut = cutVideo(
    video(10),
    levels(10, [
      [1, 1.5],
      [4, 9],
    ]),
    true,
    removed,
  );
  // Quedan una décima antes de la toma mala y lo bueno: solo se conserva lo segundo.
  expect(cut.segments).toHaveLength(1);
  expect((cut.segments[0]?.sourceIn ?? 0) / S).toBeCloseTo(3.8, 1);
  const words = placeWords(cut, heard);
  expect(words.map(({ text }) => text)).toEqual([' Bien']);
  expect(words[0]?.start).toBeCloseTo(0.2, 1);

  const loud = cutVideo(video(10), undefined, false, removed);
  expect(loud.segments).toHaveLength(2);
  expect(loud.duration / S).toBeCloseTo(7.1, 1);
});

test('una receta guardada antes sigue valiendo, sin cortes nuevos', () => {
  const old: Partial<Recipe> = recipe({ split: '60', silences: true });
  delete old.retakes;
  delete old.best;
  const parsed = recipeSchema.parse(old);
  expect(parsed).toMatchObject({ retakes: false, best: 'all', split: '60' });
  for (const id of PRESET_IDS) {
    expect(
      presetOf({
        ...PRESETS[id],
        title: '',
        handle: '',
        color: '',
        about: '',
        language: 'es',
        precise: true,
      }),
    ).toBe(id);
  }
});

test('solo escucha si algo depende de lo que se dice', () => {
  expect(needsSpeech(recipe())).toBe(false);
  expect(needsSpeech(recipe({ best: '5' }))).toBe(false);
  expect(needsSpeech(recipe({ best: '5', split: '30' }))).toBe(true);
  expect(needsSpeech(recipe({ retakes: true }))).toBe(true);
  expect(needsSpeech(recipe({ captions: 'viral' }))).toBe(true);
  expect(cutsBySpeech(recipe({ captions: 'viral' }))).toBe(false);
});

test('el color propio pinta la palabra que suena y el titular, y se lee encima', () => {
  const cut = cutVideo(video(5), undefined, false);
  const build = (color: string) =>
    buildPart(cut, {
      ...part,
      recipe: recipe({ captions: 'viral', title: 'Hola', color }),
      words: [{ start: 1, end: 1.5, text: ' Hola' }],
      range: { start: 0, end: cut.duration },
    })
      .tracks.flatMap(({ clips }) => clips)
      .filter((clip) => clip.kind === 'text');
  const [caption, title] = build('#1a237e');
  expect(caption).toMatchObject({ highlight: { type: 'color', color: '#1a237e' } });
  expect(title).toMatchObject({ text: { box: '#1a237e', color: '#ffffff' } });
  expect(build('')[1]).toMatchObject({ text: { box: '#ffffff', color: '#111111' } });
});

test('los subtítulos van en la unión solo mientras el cuadro está repartido', () => {
  const cut = cutVideo(video(10), undefined, false);
  const face = (x: number, talk: number) => ({ x, y: 0.4, width: 0.1, height: 0.18, talk });
  const document = buildPart(cut, {
    ...{ name: 'Prueba', label: 'Parte 1', music: undefined },
    recipe: recipe({ fit: 'duo', captions: 'viral', title: 'Mira esto' }),
    words: [
      { start: 1, end: 2, text: ' Hola' },
      { start: 8, end: 9, text: ' mundo' },
    ],
    range: { start: 0, end: cut.duration },
    faces: {
      samples: Array.from({ length: 40 }, (_, index) => ({
        ...{ at: index / 4, cut: index === 0 || index === 20 },
        faces: index < 20 ? [face(0.25, 3), face(0.75, 1)] : [face(0.5, 3)],
      })),
    },
  });
  const heights = document.tracks
    .flatMap(({ clips }) => clips)
    .flatMap((clip) => (clip.kind === 'text' ? [[clip.text.content, clip.transform.y]] : []));
  // El titular, arriba del todo: ni tapa una cara ni pisa los subtítulos.
  expect(heights).toEqual([
    ['Hola', 0],
    ['mundo', 0.2],
    ['Mira esto\nParte 1', -0.42],
  ]);
});
