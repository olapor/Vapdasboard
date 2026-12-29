import { expect, test } from 'vitest';
import { FLICKS_PER_SECOND as S, parseProjectDocument } from '@framecut/core';
import { buildPart, cutVideo } from './build';
import type { VideoAsset } from './build';
import { captionLines, correctCaptions } from './corrections';
import { PRESETS } from './recipe';

const asset: VideoAsset = {
  ...{ id: 'v', name: 'a.mp4', bytes: 1, kind: 'video', duration: 6 * S },
  ...{ width: 1080, height: 1920, averageFrameRate: 30, videoCodec: 'avc', audio: null },
};
const cut = cutVideo(asset, undefined, false);
const document = buildPart(cut, {
  recipe: {
    ...PRESETS.talk,
    title: 'Titular',
    handle: '@yo',
    color: '',
    about: '',
    language: 'es',
    precise: false,
  },
  range: { start: 0, end: cut.duration },
  words: [
    { start: 0.5, end: 1, text: ' Un' },
    { start: 1, end: 1.6, text: ' acro.' },
    { start: 3, end: 3.5, text: ' Ruido.' },
  ],
  ...{ music: undefined, label: undefined, name: 'a' },
});

test('corrige una palabra sin mover su momento, y no toca los demás textos', () => {
  const lines = captionLines(document);
  expect(lines.map(({ text }) => text)).toEqual(['Un acro.', 'Ruido.']);
  const [first, second] = lines;
  const texts = new Map([
    [first?.id ?? '', 'Un arco.'],
    [second?.id ?? '', ' '],
  ]);
  const corrected = correctCaptions(document, texts);
  expect(parseProjectDocument(corrected).ok).toBe(true);
  expect(captionLines(corrected).map(({ text }) => text)).toEqual(['Un arco.']);
  const words = (from: typeof document) =>
    from.tracks.flatMap(({ clips }) => clips).find(({ id }) => id === first?.id);
  expect(words(corrected)).toMatchObject({ words: (words(document) as { words: number[] }).words });
  const others = corrected.tracks.flatMap(({ clips }) =>
    clips.flatMap((clip) => (clip.kind === 'text' && !clip.words ? [clip.text.content] : [])),
  );
  expect(others).toEqual(['Titular', '@yo']);
});

test('con más palabras, cada una tiene su momento y en orden', () => {
  const [first] = captionLines(document);
  const corrected = correctCaptions(document, new Map([[first?.id ?? '', 'Un arco iris o dos']]));
  const clip = corrected.tracks.flatMap(({ clips }) => clips).find(({ id }) => id === first?.id);
  if (clip?.kind !== 'text' || !clip.words) throw new Error('Sin palabras');
  expect(clip.words).toHaveLength(5);
  expect(clip.words).toEqual([...clip.words].sort((a, b) => a - b));
  expect(clip.words.at(-1)).toBeLessThan(clip.duration);
});
