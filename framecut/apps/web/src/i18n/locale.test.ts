import { expect, it } from 'vitest';
import { resolveLocale } from './locale';

it.each([
  ['la elección guardada manda', 'en', 'es-ES,es;q=0.9', 'en'],
  ['ignora una cookie desconocida', 'xx', 'es-ES', 'es'],
  ['usa el idioma del navegador', undefined, 'es-MX,es;q=0.9,en;q=0.8', 'es'],
  ['respeta la prioridad', undefined, 'es;q=0.2, en-GB;q=0.9', 'en'],
  ['busca el primero admitido', undefined, 'fr-FR,fr;q=0.9,es;q=0.5,en;q=0.3', 'es'],
  ['sin idioma admitido, inglés', undefined, 'ja', 'en'],
  ['sin cabecera, inglés', undefined, null, 'en'],
])('%s', (_, saved, header, expected) => {
  expect(resolveLocale(saved, header)).toBe(expected);
});
