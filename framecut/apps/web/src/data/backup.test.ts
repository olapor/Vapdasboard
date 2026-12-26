import 'fake-indexeddb/auto';
import { beforeEach, expect, it, vi } from 'vitest';
import { createMediaClip, createProject } from '@framecut/core';
import type { ProjectDocument } from '@framecut/core';
import { createBackup, restoreBackup } from './backup';
import { createConnection } from './database';
import { createIndexedDbRepository } from './indexeddb-repository';
import type { MediaRecord, MediaStore } from './media-store';
import type { ProjectRepository } from './project-repository';

/** `fake-indexeddb` no guarda Blobs en Node; el recorrido con el almacén real está en e2e. */
function memoryMedia() {
  const records = new Map<string, MediaRecord>();
  const store: MediaStore = {
    put: (record) => Promise.resolve(void records.set(record.id, record)),
    get: (id) => Promise.resolve(records.get(id)),
    collectGarbage: () => Promise.resolve(),
  };
  return { records, store };
}

let repository: ProjectRepository;
let media: ReturnType<typeof memoryMedia>;
let document: ProjectDocument;

beforeEach(async () => {
  vi.stubGlobal('navigator', { locks: { request: () => Promise.resolve() } });
  repository = createIndexedDbRepository(createConnection(`copia-${crypto.randomUUID()}`));
  media = memoryMedia();
  const project = createProject(
    { name: 'Mío' },
    { createId: () => crypto.randomUUID(), now: new Date(0) },
  );
  const image = { kind: 'image' as const, bytes: 3, width: 4, height: 2 };
  document = {
    ...project,
    assets: { a: { ...image, id: 'a', name: 'a.png' }, b: { ...image, id: 'b', name: 'b.png' } },
    tracks: project.tracks.map((track) =>
      track.kind === 'video'
        ? {
            ...track,
            clips: ['a', 'b'].map((assetId, i) =>
              createMediaClip({
                id: `clip-${assetId}`,
                assetId,
                start: i * 100,
                duration: 100,
                sourceIn: 0,
                sourceOut: 100,
                speed: 1,
              }),
            ),
          }
        : track,
    ),
  };
  await media.store.put({
    id: 'a',
    file: new Blob(['uno'], { type: 'image/png' }),
    thumbnail: new Blob(['mini'], { type: 'image/webp' }),
    peaks: new Uint8Array([1, 2, 3]),
  });
  await media.store.put({
    id: 'b',
    file: new Blob(['dos!'], { type: 'text/html' }),
    thumbnail: null,
    peaks: null,
  });
});

it('ida y vuelta: mismos clips y archivos, con identidad propia', async () => {
  const { blob, missing } = await createBackup(document, media.store);
  expect(missing).toEqual([]);
  const target = memoryMedia();
  const restored = await restoreBackup(blob, repository, target.store);

  expect(restored.id).not.toBe(document.id);
  expect(await repository.load(restored.id)).toMatchObject({ status: 'ok', document: restored });
  const clips = restored.tracks.flatMap((track) => track.clips);
  const files = clips.map((clip) =>
    clip.kind === 'media' ? target.records.get(clip.assetId) : undefined,
  );
  expect(files.map((record) => record?.id)).not.toContain('a');
  expect(await files[0]?.file.text()).toBe('uno');
  expect(await files[0]?.thumbnail?.text()).toBe('mini');
  expect(files[0]?.peaks).toEqual(new Uint8Array([1, 2, 3]));
  expect(await files[1]?.file.text()).toBe('dos!');
  // Un tipo que el navegador podría ejecutar no se conserva.
  expect(files.map((record) => record?.file.type)).toEqual(['image/png', '']);
});

it('avisa de lo que falta en vez de callarlo', async () => {
  media.records.delete('b');
  const { blob, missing } = await createBackup(document, media.store);
  expect(missing).toEqual(['b.png']);
  await expect(restoreBackup(blob, repository, memoryMedia().store)).resolves.toBeDefined();
});

it('rechaza lo que no sirve sin guardar nada', async () => {
  const { blob } = await createBackup(document, media.store);
  const newer = new Uint8Array(await blob.arrayBuffer());
  newer[11] = 9;
  const broken = new Uint8Array(await blob.arrayBuffer());
  broken[16] = 0;
  const cases: [Blob, string][] = [
    [new Blob([]), 'not-a-backup'],
    [new Blob(['una foto cualquiera, bastante larga']), 'not-a-backup'],
    [blob.slice(0, 40), 'incomplete'],
    [blob.slice(0, blob.size - 1), 'incomplete'],
    [new Blob([blob, 'x']), 'incomplete'],
    [new Blob([newer]), 'newer-version'],
    [new Blob([broken]), 'invalid'],
  ];
  const target = memoryMedia();
  for (const [file, reason] of cases) {
    await expect(restoreBackup(file, repository, target.store)).rejects.toMatchObject({ reason });
  }
  expect(target.records.size).toBe(0);
  expect(await repository.list()).toEqual([]);
});
