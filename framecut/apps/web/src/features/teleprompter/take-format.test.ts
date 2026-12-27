import { expect, it } from 'vitest';
import { chooseMimeType, plainType, takeFileName } from './take-format';

it('prefiere MP4, luego WebM, y si no deja elegir al navegador', () => {
  expect(chooseMimeType(() => true)).toMatch(/^video\/mp4/);
  expect(chooseMimeType((type) => type === 'video/mp4')).toBe('video/mp4');
  expect(chooseMimeType((type) => type.startsWith('video/webm'))).toBe(
    'video/webm;codecs=vp9,opus',
  );
  expect(chooseMimeType(() => false)).toBeUndefined();
});

it.each([
  ['video/mp4;codecs=avc1.640028,mp4a.40.2', 'video/mp4', 'Toma.mp4'],
  ['video/webm; codecs="vp9,opus"', 'video/webm', 'Toma.webm'],
  ['VIDEO/QUICKTIME', 'video/quicktime', 'Toma.mov'],
  ['', 'video/mp4', 'Toma.mp4'],
])('%s', (mimeType, type, name) => {
  expect(plainType(mimeType)).toBe(type);
  expect(takeFileName('Toma', mimeType)).toBe(name);
});
