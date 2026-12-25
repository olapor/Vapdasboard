import { parseProjectDocument } from '@framecut/core';
import type { ProjectDocument } from '@framecut/core';
import type { ProjectRepository } from './project-repository';

/*
 * Al cerrar o recargar la página no da tiempo a escribir en IndexedDB, que es asíncrono. Lo que quede sin
 * guardar se deja en `localStorage`, que es inmediato, y se pasa a su sitio al volver.
 */
const PREFIX = 'framecut-rescate:';

export interface Unsaved {
  document: ProjectDocument;
  /** Revisiones guardadas sobre las que se puede aplicar sin pisar el trabajo de otra pestaña. */
  revisions: readonly number[];
}

/** Devuelve `false` si no cabe. */
export function keepUnsaved({ document, revisions }: Unsaved): boolean {
  try {
    localStorage.setItem(PREFIX + document.id, JSON.stringify({ document, revisions }));
    return true;
  } catch {
    return false;
  }
}

export function forgetUnsaved(projectId: string): void {
  try {
    localStorage.removeItem(PREFIX + projectId);
  } catch {
    // Sin acceso a `localStorage` tampoco se pudo dejar nada.
  }
}

/** Guarda lo que quedó pendiente en la visita anterior. Hay que llamarla antes de leer proyectos. */
export async function restoreUnsaved(repository: ProjectRepository): Promise<void> {
  for (const key of pendingKeys()) {
    const id = key.slice(PREFIX.length);
    const unsaved = read(key);
    const stored = unsaved && (await repository.load(id));
    if (
      unsaved?.document.id === id &&
      stored?.status === 'ok' &&
      unsaved.revisions.includes(stored.revision)
    ) {
      // Si falla, la copia se conserva para el próximo intento.
      await repository.save(unsaved.document, stored.revision);
    }
    forgetUnsaved(id);
  }
}

function pendingKeys(): string[] {
  try {
    return Object.keys(localStorage).filter((key) => key.startsWith(PREFIX));
  } catch {
    return [];
  }
}

function read(key: string): Unsaved | undefined {
  try {
    const { document, revisions } = JSON.parse(localStorage.getItem(key) ?? '') as {
      document?: unknown;
      revisions?: unknown;
    };
    const parsed = parseProjectDocument(document);
    if (!parsed.ok || !Array.isArray(revisions)) return undefined;
    return { document: parsed.document, revisions: revisions as number[] };
  } catch {
    return undefined;
  }
}
