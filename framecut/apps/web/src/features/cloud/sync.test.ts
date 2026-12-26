import 'fake-indexeddb/auto';
import { createProject, execute, createEditState } from '@framecut/core';
import type { ProjectDocument } from '@framecut/core';
import { beforeEach, describe, expect, it, vi } from 'vitest';
import { CloudRequestError } from '@/data/cloud-client';
import type { CloudRepository } from '@/data/cloud-client';
import { createCloudLinks } from '@/data/cloud-links';
import type { CloudFile, CloudProject } from '@/data/cloud-types';
import { createConnection } from '@/data/database';
import { createIndexedDbRepository } from '@/data/indexeddb-repository';
import { createMediaStore } from '@/data/media-store';
import { RevisionConflictError } from '@/data/project-repository';
import { createCloudSync, isSameDocument } from './sync';
import type { CloudStatus } from './sync';

vi.stubGlobal('navigator', {
  storage: { persisted: () => Promise.resolve(true) },
  locks: { request: (_: string, __: unknown, task: () => unknown) => Promise.resolve(task()) },
});

const signal = new AbortController().signal;
const quiet = () => undefined;
let database = 0;

/** La nube, con las mismas reglas de revisión que la base de datos. */
function createFakeCloud() {
  const projects = new Map<string, { document: ProjectDocument; meta: CloudProject }>();
  const files = new Map<string, { file: Blob; status: CloudFile['status'] }>();
  let clock = 0;
  const cloud: CloudRepository & { lose?: 'reply' } = {
    list: () => Promise.resolve([...projects.values()].map(({ meta }) => ({ ...meta }))),
    create(document) {
      if (projects.has(document.id)) throw new CloudRequestError('project_exists');
      const { width, height, frameRate, background } = document.settings;
      clock += 1;
      const meta = {
        ...{ id: document.id, name: document.name, width, height, frameRate, background },
        ...{ revision: 1, createdAt: `t${clock}`, updatedAt: `t${clock}` },
      };
      projects.set(document.id, { document: structuredClone(document), meta });
      if (cloud.lose) throw new CloudRequestError('offline');
      return Promise.resolve();
    },
    load(id) {
      const stored = projects.get(id);
      if (!stored) return Promise.resolve({ status: 'not-found' });
      const { document, meta } = structuredClone(stored);
      return Promise.resolve({ status: 'ok', document, revision: meta.revision });
    },
    save(document, expected) {
      const stored = projects.get(document.id);
      if (stored?.meta.revision !== expected) {
        return Promise.reject(new RevisionConflictError(document.id));
      }
      stored.document = structuredClone(document);
      stored.meta.revision += 1;
      if (cloud.lose) return Promise.reject(new CloudRequestError('offline'));
      return Promise.resolve(stored.meta.revision);
    },
    remove: (id) => Promise.resolve(void projects.delete(id)),
    files: () => Promise.resolve([...files].map(([id, { status }]) => ({ id, status }))),
    upload({ assetId, file, onProgress }) {
      files.set(assetId, { file, status: 'ready' });
      onProgress(file.size);
      return Promise.resolve();
    },
    download: (id) => Promise.resolve(files.get(id)?.file ?? new Blob()),
  };
  return { cloud, projects, files };
}

function createDevice(cloud: CloudRepository, accountId = 'ana') {
  database += 1;
  const connect = createConnection(`dispositivo-${database}`);
  const local = createIndexedDbRepository(connect);
  const media = createMediaStore(connect);
  const sync = createCloudSync({
    ...{ accountId, local, media, cloud },
    links: createCloudLinks(`enlaces-${database}`),
    describe: () => Promise.resolve({ thumbnail: new Blob(['mini']), peaks: null }),
    exclusive: (_, task) => task(),
  });
  const rename = async (id: string, name: string) => {
    const stored = await local.load(id);
    if (stored.status !== 'ok') throw new Error('No está');
    const { document } = execute(createEditState(stored.document), {
      type: 'project.rename',
      payload: { name },
    });
    await local.save(document, stored.revision);
  };
  const nameOf = async (id: string) => {
    const stored = await local.load(id);
    return stored.status === 'ok' ? stored.document.name : stored.status;
  };
  return {
    ...{ local, media, sync, rename, nameOf },
    push: (id: string, create = false) => sync.sync(id, quiet, signal, { create }),
    pull: (id: string) => sync.pull(id, quiet, signal),
    keepBoth: (id: string) => sync.keepBoth(id, (name) => `${name} (aquí)`, quiet, signal),
  };
}

const newDocument = (assets: ProjectDocument['assets'] = {}): ProjectDocument => ({
  ...createProject({ name: 'Viaje' }, { createId: () => crypto.randomUUID(), now: new Date() }),
  assets,
});
const image = (id: string, bytes: number) => ({
  ...{ id, name: 'foto.png', bytes, kind: 'image' as const, width: 1, height: 1 },
});

let fake: ReturnType<typeof createFakeCloud>;
let here: ReturnType<typeof createDevice>;
let there: ReturnType<typeof createDevice>;
let id: string;
const synced: CloudStatus = { kind: 'synced' };

beforeEach(async () => {
  fake = createFakeCloud();
  here = createDevice(fake.cloud);
  there = createDevice(fake.cloud);
  const document = newDocument();
  ({ id } = document);
  await here.local.create(document);
});

describe('sincronización', () => {
  it('no sube nada que no se haya pedido', async () => {
    expect(await here.push(id)).toEqual({ kind: 'local' });
    expect(fake.projects.size).toBe(0);
  });

  it('va y vuelve entre dos dispositivos', async () => {
    expect(await here.push(id, true)).toEqual(synced);
    expect(await there.pull(id)).toEqual(synced);
    await there.rename(id, 'Roma');
    expect(await there.push(id)).toEqual(synced);

    expect(await here.push(id)).toEqual({ kind: 'newer' });
    expect(await here.nameOf(id)).toBe('Viaje');
    expect(await here.pull(id)).toEqual(synced);
    expect(await here.nameOf(id)).toBe('Roma');
    expect(await here.push(id)).toEqual(synced);
  });

  it('si cambia en los dos sitios no toca ninguno, y se pueden conservar ambos', async () => {
    await here.push(id, true);
    await there.pull(id);
    await here.rename(id, 'De aquí');
    await there.rename(id, 'De allí');
    await there.push(id);

    for (const attempt of [here.push, here.pull]) {
      expect(await attempt(id)).toEqual({ kind: 'conflict' });
      expect(await here.nameOf(id)).toBe('De aquí');
      expect(fake.projects.get(id)?.document.name).toBe('De allí');
    }
    expect(await here.keepBoth(id)).toEqual(synced);
    expect(await here.nameOf(id)).toBe('De allí');
    expect((await here.local.list()).map(({ name }) => name).sort()).toEqual([
      'De allí',
      'De aquí (aquí)',
    ]);
  });

  it('perder la respuesta después de guardar no crea un conflicto', async () => {
    fake.cloud.lose = 'reply';
    await expect(here.push(id, true)).rejects.toThrow('offline');
    delete fake.cloud.lose;
    expect(await here.push(id)).toEqual(synced);

    await here.rename(id, 'Otra vez');
    fake.cloud.lose = 'reply';
    await expect(here.push(id)).rejects.toThrow('offline');
    delete fake.cloud.lose;
    expect(await here.push(id)).toEqual(synced);
    expect(fake.projects.get(id)?.document.name).toBe('Otra vez');
  });

  it('un proyecto borrado de la nube no reaparece ni se borra de aquí', async () => {
    await here.push(id, true);
    await there.pull(id);
    expect(await there.sync.detach(id)).toEqual({ kind: 'local' });
    await here.rename(id, 'Sigue aquí');
    expect(await here.push(id)).toEqual({ kind: 'local' });
    expect(fake.projects.size).toBe(0);
    expect(await here.nameOf(id)).toBe('Sigue aquí');
    expect(await there.nameOf(id)).toBe('Viaje');
  });

  it('borrado y vuelto a subir por otro, con la misma revisión, es un conflicto', async () => {
    await here.push(id, true);
    await there.pull(id);
    await there.sync.detach(id);
    await there.rename(id, 'De allí');
    await there.push(id, true);
    await here.rename(id, 'De aquí');
    expect(await here.push(id)).toEqual({ kind: 'conflict' });
    expect(fake.projects.get(id)?.document.name).toBe('De allí');
  });

  it('los enlaces de una cuenta no sirven para otra', async () => {
    await here.push(id, true);
    expect(await here.sync.inspect(id, [])).toEqual({ kind: 'local' });
    expect(await here.sync.inspect(id, await fake.cloud.list())).toEqual(synced);
  });
});

describe('archivos', () => {
  const file = new Blob(['contenido']);
  const assetId = crypto.randomUUID();
  beforeEach(async () => {
    const document = newDocument({ [assetId]: image(assetId, file.size) });
    ({ id } = document);
    await here.local.create(document);
    await here.media.put({ id: assetId, file, thumbnail: null, peaks: null });
  });

  it('llegan al otro dispositivo con su miniatura', async () => {
    expect(await here.push(id, true)).toEqual(synced);
    expect(await there.pull(id)).toEqual(synced);
    const record = await there.media.get(assetId);
    expect(await record?.file.text()).toBe('contenido');
    expect(record?.thumbnail?.size).toBe(4);
  });

  it('mientras el servidor los comprueba, se dice; después se completa', async () => {
    await here.push(id, true);
    fake.files.get(assetId)!.status = 'processing';
    expect(await here.push(id)).toEqual({ kind: 'checking' });
    expect(await there.pull(id)).toEqual({ kind: 'checking' });
    expect(await there.media.get(assetId)).toBeUndefined();
    fake.files.get(assetId)!.status = 'ready';
    expect(await there.push(id)).toEqual(synced);
    expect(await there.media.get(assetId)).toBeDefined();
  });

  it('un archivo rechazado no se vuelve a subir y se nombra', async () => {
    await here.push(id, true);
    fake.files.get(assetId)!.status = 'rejected';
    const upload = vi.spyOn(fake.cloud, 'upload');
    expect(await here.push(id)).toEqual({
      kind: 'incomplete',
      rejected: ['foto.png'],
      missing: [],
    });
    expect(upload).not.toHaveBeenCalled();
  });

  it('una descarga cortada no cambia nada aquí', async () => {
    await here.push(id, true);
    fake.files.get(assetId)!.file = new Blob(['conten']);
    await expect(there.pull(id)).rejects.toThrow('incompleta');
    expect(await there.nameOf(id)).toBe('not-found');
    expect(await there.media.get(assetId)).toBeUndefined();
  });
});

it('compara documentos sin mirar el orden de las claves', () => {
  expect(
    isSameDocument({ a: 1, b: { c: [1, 2], d: null } }, { b: { d: null, c: [1, 2] }, a: 1 }),
  ).toBe(true);
  expect(isSameDocument({ a: [1, 2] }, { a: [2, 1] })).toBe(false);
});
