import {
  createEditState,
  createProject,
  duplicateProject,
  execute,
  MAX_NAME_LENGTH,
} from '@framecut/core';
import type { CreateProjectInput, ProjectDocument } from '@framecut/core';
import type { MediaStore, ProjectRepository } from '@/data';
import { createBackup } from '@/data/backup';

const context = () => ({ createId: () => crypto.randomUUID(), now: new Date() });

async function loadOrThrow(repository: ProjectRepository, id: string) {
  const result = await repository.load(id);
  if (result.status !== 'ok') throw new Error(`No se puede leer el proyecto ${id}`);
  return result;
}

export async function createNewProject(
  repository: ProjectRepository,
  input: CreateProjectInput,
): Promise<ProjectDocument> {
  const document = createProject(input, context());
  await repository.create(document);
  return document;
}

export async function renameProject(repository: ProjectRepository, id: string, name: string) {
  const { document, revision } = await loadOrThrow(repository, id);
  const renamed = execute(createEditState(document), { type: 'project.rename', payload: { name } });
  if (renamed.document !== document) await repository.save(renamed.document, revision);
}

export const withSuffix = (name: string, suffix: string) =>
  name.slice(0, MAX_NAME_LENGTH - suffix.length) + suffix;

export async function copyProject(repository: ProjectRepository, id: string, suffix: string) {
  const { document } = await loadOrThrow(repository, id);
  await repository.create(duplicateProject(document, withSuffix(document.name, suffix), context()));
}

export async function backUpProject(repository: ProjectRepository, media: MediaStore, id: string) {
  const { document } = await loadOrThrow(repository, id);
  return { name: document.name, ...(await createBackup(document, media)) };
}
