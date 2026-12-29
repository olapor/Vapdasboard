import { DEFAULT_TEXT } from '@framecut/core';
import { expect, it } from 'vitest';
import { layoutText, TEXT_LAYOUT_HEIGHT } from './text-box';
import { breakLines } from './text-layout';

// Fallo 7 de docs/auditoria-fases-1-5.md.
it('una palabra más ancha que la imagen también se parte', () => {
  const lines = breakLines('x'.repeat(50), 20, (text) => text.length);
  expect(Math.max(...lines.map((line) => line.length))).toBeLessThanOrEqual(20);
});

it('una palabra que no cabe por poco reduce el texto en vez de partirse', () => {
  const frame = { width: 1080, height: 1920 };
  const room = ((1080 * TEXT_LAYOUT_HEIGHT) / 1920) * 0.9;
  const of = (letters: number, content: string) =>
    layoutText({ ...DEFAULT_TEXT, content }, frame, (text) => (text.length * room) / letters);
  const block = of(10, 'la representativa');
  expect(block.lines).toEqual(['la', 'representativa']);
  expect(block.width * block.fit).toBeCloseTo(room);
  expect(of(20, 'la representativa')).toMatchObject({ fit: 1, lines: ['la representativa'] });
  // Reducir tanto dejaría un texto ilegible.
  expect(of(10, 'x'.repeat(40)).lines).toHaveLength(4);
});
