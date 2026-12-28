import { expect, it } from 'vitest';
import { createTextClip } from '../project/clip';
import { FLICKS_PER_SECOND as S } from '../time';
import { exportFrameCount } from './settings';

const track = {
  id: 't',
  kind: 'text' as const,
  name: 'T1',
  muted: false,
  hidden: false,
  locked: false,
  transitions: [],
};

it('cuenta los fotogramas en los fps de salida, sin perder el final', () => {
  const clip = createTextClip({ id: 'c', start: 0, duration: S, preset: 'title', content: 'x' });
  const document = { tracks: [{ ...track, clips: [clip] }] };
  expect(exportFrameCount(document, { frameRate: { num: 25, den: 1 } })).toBe(25);
  expect(exportFrameCount(document, { frameRate: { num: 24000, den: 1001 } })).toBe(24);
  expect(exportFrameCount({ tracks: [] }, { frameRate: { num: 25, den: 1 } })).toBe(0);
});
