import 'fake-indexeddb/auto';
import { afterEach, beforeEach, expect, it, vi } from 'vitest';
import { openDB } from 'idb';
import { createEditState, createProject, execute } from '@framecut/core';
import { createConnection } from './database';
import { createIndexedDbRepository } from './indexeddb-repository';
import { createMediaStore } from './media-store';

let name: string;
let editing = false;

beforeEach(() => {
  name = `medios-${crypto.randomUUID()}`;
  editing = false;
  // Node no tiene Web Locks; basta con lo que decide el almacén: si el bloqueo está libre o no.
  vi.stubGlobal('navigator', {
    locks: {
      request: (_name: string, _options: unknown, run: (lock: object | null) => unknown) =>
        Promise.resolve(run(editing ? null : {})),
    },
  });
});
afterEach(() => vi.unstubAllGlobals());

const record = (id: string) => ({ id, file: new Blob([id]), thumbnail: null, peaks: null });

async function setup() {
  const connect = createConnection(name);
  const repository = createIndexedDbRepository(connect);
  const store = createMediaStore(connect);
  await store.put(record('usado'));
  await store.put(record('huérfano'));
  const project = createProject(
    { name: 'x' },
    { createId: () => crypto.randomUUID(), now: new Date() },
  );
  const asset = { kind: 'image', id: 'usado', name: 'a', bytes: 1, width: 1, height: 1 } as const;
  const { document } = execute(createEditState(project), {
    type: 'assets.add',
    payload: { assets: [asset] },
  });
  await repository.create(document);
  return { store, repository, document };
}

it('borra solo los archivos que ningún proyecto usa', async () => {
  const { store, repository, document } = await setup();
  await store.collectGarbage();
  expect(await store.get('huérfano')).toBeUndefined();
  expect(await store.get('usado')).toBeDefined();
  await repository.remove(document.id);
  await store.collectGarbage();
  expect(await store.get('usado')).toBeUndefined();
});

it('no borra nada con un editor abierto', async () => {
  const { store } = await setup();
  editing = true;
  await store.collectGarbage();
  expect(await store.get('huérfano')).toBeDefined();
});

it('no borra nada si hay un documento ilegible', async () => {
  const { store } = await setup();
  const db = await openDB(name);
  await db.put('documents', { id: 'roto', revision: 1, document: 'basura' });
  db.close();
  await store.collectGarbage();
  expect(await store.get('huérfano')).toBeDefined();
});

it('una base de datos de la versión anterior conserva sus proyectos', async () => {
  const old = await openDB(name, 1, {
    upgrade(db) {
      db.createObjectStore('projects', { keyPath: 'id' });
      db.createObjectStore('documents', { keyPath: 'id' });
    },
  });
  await old.put('projects', { id: 'antiguo' });
  old.close();
  const connect = createConnection(name);
  expect(await (await connect()).getAllKeys('projects')).toEqual(['antiguo']);
  await createMediaStore(connect).put(record('nuevo'));
});
