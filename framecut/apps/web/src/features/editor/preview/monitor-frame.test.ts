import { expect, it } from 'vitest';
import { createProject, FLICKS_PER_SECOND } from '@framecut/core';
import { outputSize, shownTime } from './monitor-frame';

const HD = { width: 1920, height: 1080 };

it('dibuja los píxeles que se ven, sin pasar de los del proyecto', () => {
  expect(outputSize(HD, { width: 640, height: 600 }, 2)).toEqual({ width: 1280, height: 720 });
  expect(outputSize(HD, { width: 1600, height: 400 }, 1)).toEqual({ width: 711, height: 400 });
  expect(outputSize(HD, { width: 3000, height: 3000 }, 3)).toEqual(HD);
  expect(outputSize(HD, { width: 0, height: 300 }, 1)).toBeUndefined();
});

it('en el final exacto muestra el último fotograma', () => {
  const project = createProject({ name: 'x' }, { createId: () => 'id', now: new Date(0) });
  expect(shownTime(project, 0)).toBe(0);
  const clip = { id: 'c', assetId: 'a', start: 0, sourceIn: 0, sourceOut: 1, speed: 1 };
  const [track] = project.tracks;
  if (!track) throw new Error('Sin pistas');
  const document = {
    ...project,
    tracks: [{ ...track, clips: [{ ...clip, duration: FLICKS_PER_SECOND }] }],
  };
  expect(shownTime(document, FLICKS_PER_SECOND)).toBe((FLICKS_PER_SECOND * 24) / 25);
  expect(shownTime(document, FLICKS_PER_SECOND / 5)).toBe(FLICKS_PER_SECOND / 5);
  expect(shownTime(document, FLICKS_PER_SECOND * 2)).toBe(FLICKS_PER_SECOND * 2);
});
