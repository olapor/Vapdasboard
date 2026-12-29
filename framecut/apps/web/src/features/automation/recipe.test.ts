import { expect, test } from 'vitest';
import { PRESETS, recipeSchema, versionsOf } from './recipe';

const recipe = recipeSchema.parse({
  ...{ ...PRESETS.clips, language: 'es', title: '', handle: '' },
});

test('las versiones cambian de estilo y la primera es la receta tal cual', () => {
  expect(versionsOf(recipe)).toEqual([recipe]);
  const five = versionsOf({ ...recipe, versions: '5' });
  expect(five).toHaveLength(5);
  expect(five[0]?.captions).toBe('karaoke');
  expect(new Set(five.map(({ captions }) => captions)).size).toBe(5);
  const silent = versionsOf({ ...recipe, captions: 'none', versions: '5' });
  expect(new Set(silent.map(({ filter }) => filter)).size).toBe(5);
  expect(silent.every(({ captions }) => captions === 'none')).toBe(true);
});

test('una receta guardada antes de estas opciones sigue valiendo', () => {
  const { words, lead, versions, headlines, about, ...old } = recipe;
  expect(recipeSchema.parse(old)).toMatchObject({
    ...{ words: 'auto', lead: '0', versions: '1', headlines: false, about: '' },
  });
  expect([words, lead, versions, headlines, about]).toHaveLength(5);
});
