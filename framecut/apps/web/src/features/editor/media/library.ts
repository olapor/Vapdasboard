import type { Asset, ProjectDocument } from '@framecut/core';

export const LIBRARY_FILTERS = ['all', 'video', 'audio', 'image', 'unused'] as const;
export const LIBRARY_SORTS = ['added', 'name', 'duration', 'size'] as const;
export type LibraryFilter = (typeof LIBRARY_FILTERS)[number];
export type LibrarySort = (typeof LIBRARY_SORTS)[number];

export interface LibraryView {
  query: string;
  filter: LibraryFilter;
  sort: LibrarySort;
}

export const ALL_ASSETS: LibraryView = { query: '', filter: 'all', sort: 'added' };

export const usedAssets = (tracks: ProjectDocument['tracks']): ReadonlySet<string> =>
  new Set(
    tracks.flatMap(({ clips }) =>
      clips.flatMap((clip) => (clip.kind === 'media' ? [clip.assetId] : [])),
    ),
  );

/** Sin mayúsculas ni acentos: quien busca «musica» también quiere «Música». */
const plain = (text: string) =>
  text
    .normalize('NFD')
    .replaceAll(/\p{Diacritic}/gu, '')
    .toLowerCase();

const lengthOf = (asset: Asset) => ('duration' in asset ? asset.duration : 0);

/** Lo que se ve de la biblioteca. Cada palabra buscada tiene que estar en el nombre, en cualquier orden. */
export function filterAssets(
  assets: readonly Asset[],
  { query, filter, sort }: LibraryView,
  used: ReadonlySet<string>,
  locale: string,
): Asset[] {
  const words = plain(query).split(/\s+/).filter(Boolean);
  const matching = assets.filter((asset) => {
    const name = plain(asset.name);
    const kept =
      filter === 'all' || (filter === 'unused' ? !used.has(asset.id) : asset.kind === filter);
    return kept && words.every((word) => name.includes(word));
  });
  switch (sort) {
    case 'added':
      return matching;
    case 'name': {
      // Con números de verdad: «toma 2» va antes que «toma 10».
      const collator = new Intl.Collator(locale, { numeric: true, sensitivity: 'base' });
      return matching.sort((a, b) => collator.compare(a.name, b.name));
    }
    case 'duration':
      return matching.sort((a, b) => lengthOf(b) - lengthOf(a));
    case 'size':
      return matching.sort((a, b) => b.bytes - a.bytes);
  }
}
