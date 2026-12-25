import { parseProjectDocument } from '@framecut/core';
import type { ProjectDocument } from '@framecut/core';
import type { Connect } from './database';
import { RevisionConflictError } from './project-repository';
import type { LoadResult, ProjectRepository, ProjectSummary } from './project-repository';

/** Un documento que después no se podría abrir no se guarda: se conserva el último que sí. */
function assertReadable(document: ProjectDocument): void {
  const parsed = parseProjectDocument(document);
  if (!parsed.ok) throw new Error(`Documento no válido: ${parsed.detail}`);
}

function summarize(document: ProjectDocument): ProjectSummary {
  const { width, height, frameRate, background } = document.settings;
  return {
    id: document.id,
    name: document.name,
    updatedAt: new Date().toISOString(),
    width,
    height,
    frameRate,
    background,
  };
}

export function createIndexedDbRepository(connect: Connect): ProjectRepository {
  return {
    async list() {
      const summaries = await (await connect()).getAll('projects');
      return summaries.sort((a, b) => b.updatedAt.localeCompare(a.updatedAt));
    },

    async create(document) {
      assertReadable(document);
      const tx = (await connect()).transaction(['projects', 'documents'], 'readwrite');
      await Promise.all([
        tx.objectStore('projects').add(summarize(document)),
        tx.objectStore('documents').add({ id: document.id, revision: 1, document }),
        tx.done,
      ]);
    },

    async load(id): Promise<LoadResult> {
      const stored = await (await connect()).get('documents', id);
      if (!stored) return { status: 'not-found' };
      const parsed = parseProjectDocument(stored.document);
      if (!parsed.ok) {
        console.error(`Proyecto ${id} ilegible: ${parsed.detail}`);
        return { status: 'unreadable', reason: parsed.reason };
      }
      return { status: 'ok', document: parsed.document, revision: stored.revision };
    },

    async save(document, expectedRevision) {
      assertReadable(document);
      // La lectura y la escritura comparten transacción: otra pestaña no puede colarse en medio.
      const tx = (await connect()).transaction(['projects', 'documents'], 'readwrite');
      const documents = tx.objectStore('documents');
      const stored = await documents.get(document.id);
      if (stored?.revision !== expectedRevision) {
        await tx.done;
        throw new RevisionConflictError(document.id);
      }
      const revision = expectedRevision + 1;
      await Promise.all([
        documents.put({ id: document.id, revision, document }),
        tx.objectStore('projects').put(summarize(document)),
        tx.done,
      ]);
      return revision;
    },

    async remove(id) {
      const tx = (await connect()).transaction(['projects', 'documents'], 'readwrite');
      await Promise.all([
        tx.objectStore('projects').delete(id),
        tx.objectStore('documents').delete(id),
        tx.done,
      ]);
    },
  };
}
