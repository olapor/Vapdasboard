import { expect, it } from 'vitest';
import { FLICKS_PER_SECOND } from '@framecut/core';
import { formatBytes, formatDuration } from './format';

it.each([
  [0.04, '0:01'],
  [3, '0:03'],
  [65.4, '1:05'],
  [3729, '1:02:09'],
])('%s s → %s', (seconds, text) => {
  expect(formatDuration(seconds * FLICKS_PER_SECOND)).toBe(text);
});

it('usa la unidad adecuada', () => {
  expect(formatBytes(73_404, 'es')).toMatch(/^73,4\s?kB$/);
  expect(formatBytes(2_500_000_000, 'en')).toMatch(/^2.5\s?GB$/);
});
