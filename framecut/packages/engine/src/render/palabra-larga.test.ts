import { expect, it } from 'vitest';
import { breakLines } from './text-layout';

// Fallo 7 de docs/auditoria-fases-1-5.md. Al corregirlo, cambiar `it.fails` por `it`.
it.fails('una palabra más ancha que la imagen también se parte', () => {
  const lines = breakLines('x'.repeat(50), 20, (text) => text.length);
  expect(Math.max(...lines.map((line) => line.length))).toBeLessThanOrEqual(20);
});
