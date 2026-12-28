import { expect, it } from 'vitest';
import { LruCache } from './lru-cache';

it('libera lo más antiguo al superar el límite, salvo lo que está en uso', () => {
  const released: string[] = [];
  const used = new Set(['a', 'b']);
  const cache = new LruCache<string>(
    2,
    (value) => released.push(value),
    (key) => used.has(key),
  );
  for (const key of ['a', 'b', 'c', 'd']) cache.set(key, key);
  expect(released).toEqual(['c']);
  expect(cache.get('a')).toBe('a');

  used.clear();
  cache.set('e', 'e');
  expect(released).toEqual(['c', 'b', 'd']);
});
