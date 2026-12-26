import { expect, it } from 'vitest';
import { media, projectWith, S } from '../test-project';
import { gifFrameCount, gifFrameTime, gifSettingsSchema, MAX_GIF_SECONDS } from './gif-settings';

it('cuenta los fotogramas del tramo, sin pasar del final', () => {
  const { document } = projectWith({ V1: [media('a', 0, 4)] });
  const count = (start: number, duration: number, fps = 15) =>
    gifFrameCount(document, { fps, start: start * S, duration: duration * S });
  expect(count(0, 4)).toBe(60);
  expect(count(3, 4)).toBe(15);
  expect(count(0, 0.1)).toBe(2);
  expect(count(5, 1)).toBe(0);
  expect(gifFrameTime({ fps: 15, start: S }, 15)).toBe(2 * S);
});

it('no admite más de lo que se anuncia', () => {
  const settings = { width: 480, height: 270, fps: 15, start: 0 };
  const valid = (seconds: number) =>
    gifSettingsSchema.safeParse({ ...settings, duration: seconds * S }).success;
  expect(valid(MAX_GIF_SECONDS)).toBe(true);
  expect(valid(MAX_GIF_SECONDS + 1)).toBe(false);
});
