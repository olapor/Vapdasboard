import { expect, it } from 'vitest';
import { safeDestination } from './safe-destination';

it('conserva las páginas propias', () => {
  const editor = '/editor/0b7c5d1e-8a53-4c39-9d7e-0f3a2b1c4d5e';
  for (const path of ['/', '/cuenta', '/planes', editor]) expect(safeDestination(path)).toBe(path);
});

it('no sale de la web', () => {
  const hostile = [
    'https://otro.example',
    '//otro.example',
    '/\\otro.example',
    '/cuenta@otro.example',
    '/cuenta\n',
    '/%2F/otro.example',
    'javascript:alert(1)',
    '/api/sesion',
    ['/cuenta'],
    undefined,
  ];
  for (const value of hostile) expect(safeDestination(value)).toBe('/');
});
