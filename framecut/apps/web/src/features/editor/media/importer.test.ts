import { expect, it, vi } from 'vitest';
import type { Asset } from '@framecut/core';
import { MediaError } from '@framecut/engine';
import type { MediaAnalysis } from '@framecut/engine';
import { createImporter } from './importer';

const analysis = (overrides: Partial<MediaAnalysis> = {}): MediaAnalysis => ({
  asset: { kind: 'image', name: 'a.png', bytes: 1, width: 1, height: 1 },
  thumbnail: null,
  peaks: null,
  droppedAudioCodec: null,
  ...overrides,
});
const file = (name: string) => new File(['x'], name);
const settle = () => new Promise((resolve) => setTimeout(resolve, 0));

function setup() {
  const pending = new Map<
    string,
    { resolve: (a: MediaAnalysis) => void; reject: (e: unknown) => void; signal: AbortSignal }
  >();
  const imported: Asset[] = [];
  const put = vi.fn(() => Promise.resolve());
  const importer = createImporter({
    analyze: (f, _progress, signal) =>
      new Promise((resolve, reject) => pending.set(f.name, { resolve, reject, signal })),
    mediaStore: { put, get: vi.fn(), collectGarbage: vi.fn() },
    onImported: (asset) => imported.push(asset),
  });
  const entries = () => importer.store.getState().entries;
  return { importer, pending, imported, put, entries };
}

it('guarda el archivo con la misma clave que el recurso y retira la entrada', async () => {
  const { importer, pending, imported, put, entries } = setup();
  importer.add([file('a')]);
  expect(entries()).toMatchObject([{ name: 'a', status: 'running' }]);
  pending.get('a')?.resolve(analysis());
  await settle();
  expect(imported).toHaveLength(1);
  expect(put).toHaveBeenCalledWith(expect.objectContaining({ id: imported[0]?.id }));
  expect(entries()).toEqual([]);
});

it('analiza dos a la vez y continúa con la cola', async () => {
  const { importer, pending } = setup();
  importer.add([file('a'), file('b'), file('c')]);
  expect([...pending.keys()]).toEqual(['a', 'b']);
  pending.get('a')?.reject(new MediaError('damaged'));
  await settle();
  expect([...pending.keys()]).toEqual(['a', 'b', 'c']);
});

it('un fallo al guardar no deja un recurso sin archivo', async () => {
  const { importer, pending, imported, put, entries } = setup();
  put.mockRejectedValueOnce(new MediaError('storage-full'));
  importer.add([file('a')]);
  pending.get('a')?.resolve(analysis());
  await settle();
  expect(imported).toEqual([]);
  expect(entries()).toMatchObject([{ status: 'failed', error: { code: 'storage-full' } }]);
});

it('cancelar detiene el análisis y no importa nada', async () => {
  const { importer, pending, imported, entries } = setup();
  importer.add([file('a')]);
  importer.dismiss(entries()[0]?.id ?? '');
  expect(pending.get('a')?.signal.aborted).toBe(true);
  pending.get('a')?.resolve(analysis());
  await settle();
  expect(imported).toEqual([]);
  expect(entries()).toEqual([]);
});

it('avisa si el vídeo se importa sin su audio', async () => {
  const { importer, pending, imported, entries } = setup();
  importer.add([file('a')]);
  pending.get('a')?.resolve(analysis({ droppedAudioCodec: 'AC3' }));
  await settle();
  expect(imported).toHaveLength(1);
  expect(entries()).toMatchObject([{ status: 'no-audio', codec: 'AC3' }]);
});
