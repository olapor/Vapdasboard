import { expect, it } from 'vitest';
import { createMediaClip, createTextClip } from '@framecut/core';
import type { Asset, ProjectDocument } from '@framecut/core';
import { ALL_ASSETS, filterAssets, usedAssets } from './library';
import type { LibraryView } from './library';

const image = (name: string, bytes: number): Asset => ({
  ...{ kind: 'image', id: name, name, bytes, width: 1, height: 1 },
});
const audio = (name: string, duration: number): Asset => ({
  ...{ kind: 'audio', id: name, name, bytes: 5, duration },
  audio: { codec: 'AAC', channels: 2, sampleRate: 48000 },
});
const assets = [
  image('Toma 10.png', 1),
  audio('Música final.mp3', 9),
  image('toma 2.png', 7),
  audio('voz.mp3', 30),
];
const names = (view: Partial<LibraryView>, used: string[] = []) =>
  filterAssets(assets, { ...ALL_ASSETS, ...view }, new Set(used), 'es').map(({ name }) => name);

it('busca por palabras, sin acentos ni mayúsculas', () => {
  expect(names({ query: 'FINAL musica' })).toEqual(['Música final.mp3']);
  expect(names({ query: '  ' })).toHaveLength(4);
  expect(names({ query: 'nada' })).toEqual([]);
});

it('filtra por tipo y por uso', () => {
  expect(names({ filter: 'image' })).toEqual(['Toma 10.png', 'toma 2.png']);
  expect(names({ filter: 'unused' }, ['Toma 10.png', 'voz.mp3'])).toEqual([
    'Música final.mp3',
    'toma 2.png',
  ]);
});

it('ordena sin alterar la lista original', () => {
  expect(names({ sort: 'name' })).toEqual([
    'Música final.mp3',
    'toma 2.png',
    'Toma 10.png',
    'voz.mp3',
  ]);
  expect(names({ sort: 'duration' }).slice(0, 2)).toEqual(['voz.mp3', 'Música final.mp3']);
  expect(names({ sort: 'size' })[0]).toBe('toma 2.png');
  expect(names({})).toEqual(assets.map(({ name }) => name));
});

it('sabe qué archivos están en la timeline', () => {
  const position = { start: 0, duration: 1 };
  const clips = [
    createMediaClip({
      ...{ id: 'a', assetId: 'x', sourceIn: 0, sourceOut: 1, speed: 1 },
      ...position,
    }),
    createTextClip({ id: 'b', ...position, preset: 'title', content: '' }),
  ];
  expect([...usedAssets([{ clips }] as unknown as ProjectDocument['tracks'])]).toEqual(['x']);
});
