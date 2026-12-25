import 'fake-indexeddb/auto';
import { beforeEach, expect, it, vi } from 'vitest';
import { createProject } from '@framecut/core';
import { createConnection } from './database';
import { createIndexedDbRepository } from './indexeddb-repository';
import type { ProjectRepository } from './project-repository';
import { keepUnsaved, restoreUnsaved } from './rescue';

let repository: ProjectRepository;
const project = createProject(
  { name: 'Guardado' },
  { createId: () => crypto.randomUUID(), now: new Date(0) },
);
const edited = { ...project, name: 'Sin guardar' };
const storedName = async () => {
  const result = await repository.load(project.id);
  return result.status === 'ok' ? result.document.name : result.status;
};

beforeEach(async () => {
  const entries: Record<string, string> = {};
  Object.defineProperties(entries, {
    getItem: { value: (key: string) => entries[key] ?? null },
    setItem: { value: (key: string, value: string) => void (entries[key] = value) },
    removeItem: { value: (key: string) => void Reflect.deleteProperty(entries, key) },
  });
  vi.stubGlobal('localStorage', entries);
  repository = createIndexedDbRepository(createConnection(`rescate-${crypto.randomUUID()}`));
  await repository.create(project);
});

it('recupera el último cambio, una sola vez', async () => {
  keepUnsaved({ document: edited, revisions: [1] });
  await restoreUnsaved(repository);
  expect(await storedName()).toBe('Sin guardar');
  expect(Object.keys(localStorage)).toEqual([]);
});

it('no pisa lo que haya guardado otra pestaña', async () => {
  keepUnsaved({ document: edited, revisions: [1] });
  await repository.save({ ...project, name: 'De otra pestaña' }, 1);
  await restoreUnsaved(repository);
  expect(await storedName()).toBe('De otra pestaña');
});

it('si no se puede guardar, lo conserva para el próximo intento', async () => {
  keepUnsaved({ document: edited, revisions: [1] });
  vi.spyOn(repository, 'save').mockRejectedValueOnce(new Error('sin espacio'));
  await expect(restoreUnsaved(repository)).rejects.toThrow('sin espacio');
  await restoreUnsaved(repository);
  expect(await storedName()).toBe('Sin guardar');
});

it('descarta lo ilegible y lo de un proyecto eliminado', async () => {
  localStorage.setItem(`framecut-rescate:${project.id}`, '{');
  await restoreUnsaved(repository);
  expect(await storedName()).toBe('Guardado');
  keepUnsaved({ document: edited, revisions: [1] });
  await repository.remove(project.id);
  await restoreUnsaved(repository);
  expect(await storedName()).toBe('not-found');
  expect(Object.keys(localStorage)).toEqual([]);
});
