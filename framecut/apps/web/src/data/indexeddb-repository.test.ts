import 'fake-indexeddb/auto';
import { openDB } from 'idb';
import { beforeEach, describe, expect, it, vi } from 'vitest';
import { createProject } from '@framecut/core';
import {
  copyProject,
  createNewProject,
  renameProject,
} from '@/features/projects/project-operations';
import { createConnection } from './database';
import { createIndexedDbRepository } from './indexeddb-repository';
import { RevisionConflictError } from './project-repository';
import type { ProjectRepository } from './project-repository';

let databaseName: string;
let repository: ProjectRepository;

beforeEach(() => {
  databaseName = `prueba-${crypto.randomUUID()}`;
  repository = createIndexedDbRepository(createConnection(databaseName));
});

const project = (name = 'Corto') =>
  createProject({ name }, { createId: () => crypto.randomUUID(), now: new Date() });

describe('repositorio IndexedDB', () => {
  it('conserva el proyecto entre conexiones', async () => {
    const document = project();
    await repository.create(document);
    const reopened = createIndexedDbRepository(createConnection(databaseName));
    expect(await reopened.load(document.id)).toEqual({ status: 'ok', document, revision: 1 });
  });

  it('guarda el documento y actualiza el resumen a la vez', async () => {
    const document = project();
    await repository.create(document);
    const changed = { ...document, name: 'Largo' };
    expect(await repository.save(changed, 1)).toBe(2);
    expect(await repository.load(document.id)).toMatchObject({ document: changed, revision: 2 });
    expect((await repository.list()).map((p) => p.name)).toEqual(['Largo']);
  });

  it('rechaza guardar sobre una revisión que no es la leída', async () => {
    const document = project();
    await repository.create(document);
    const otherTab = createIndexedDbRepository(createConnection(databaseName));
    await otherTab.save({ ...document, name: 'Otra pestaña' }, 1);
    await expect(repository.save({ ...document, name: 'Esta' }, 1)).rejects.toThrow(
      RevisionConflictError,
    );
    expect(await repository.load(document.id)).toMatchObject({
      document: { name: 'Otra pestaña' },
    });
  });

  it('de dos guardados simultáneos solo gana uno', async () => {
    const document = project();
    await repository.create(document);
    const results = await Promise.allSettled([
      repository.save({ ...document, name: 'A' }, 1),
      createIndexedDbRepository(createConnection(databaseName)).save({ ...document, name: 'B' }, 1),
    ]);
    expect(results.map((r) => r.status).sort()).toEqual(['fulfilled', 'rejected']);
  });

  it('no resucita un proyecto eliminado al guardar', async () => {
    const document = project();
    await repository.create(document);
    await repository.remove(document.id);
    await expect(repository.save(document, 1)).rejects.toThrow(RevisionConflictError);
    expect(await repository.list()).toEqual([]);
    expect(await repository.load(document.id)).toEqual({ status: 'not-found' });
  });

  it('informa de un documento dañado en lugar de abrirlo', async () => {
    const error = vi.spyOn(console, 'error').mockImplementation(() => undefined);
    const document = project();
    await repository.create(document);
    const db = await openDB(databaseName);
    await db.put('documents', { id: document.id, revision: 1, document: { roto: true } });
    db.close();
    expect(await repository.load(document.id)).toEqual({ status: 'unreadable', reason: 'invalid' });
    expect(error).toHaveBeenCalledOnce();
    error.mockRestore();
  });
});

describe('operaciones de proyecto', () => {
  it('ordena del más reciente al más antiguo', async () => {
    vi.useFakeTimers({ toFake: ['Date'], now: new Date('2026-01-01T00:00:00Z') });
    const first = await createNewProject(repository, { name: 'Primero' });
    vi.setSystemTime(new Date('2026-01-02T00:00:00Z'));
    await createNewProject(repository, { name: 'Segundo' });
    expect((await repository.list()).map((p) => p.name)).toEqual(['Segundo', 'Primero']);
    vi.setSystemTime(new Date('2026-01-03T00:00:00Z'));
    await renameProject(repository, first.id, 'Renombrado');
    expect((await repository.list()).map((p) => p.name)).toEqual(['Renombrado', 'Segundo']);
    vi.useRealTimers();
  });

  it('duplica con identidad propia y respeta la longitud máxima del nombre', async () => {
    const source = await createNewProject(repository, { name: 'x'.repeat(120) });
    await copyProject(repository, source.id, ' (copia)');
    const copy = (await repository.list()).find((p) => p.id !== source.id);
    expect(copy?.name).toHaveLength(120);
    expect(copy?.name.endsWith(' (copia)')).toBe(true);
  });
});
