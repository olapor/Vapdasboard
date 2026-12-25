import type { ProjectDocument } from '@framecut/core';
import { RevisionConflictError } from '@/data/project-repository';

export type SaveStatus = 'saved' | 'pending' | 'saving' | 'error' | 'conflict';

interface AutosaverOptions {
  revision: number;
  save: (document: ProjectDocument, expectedRevision: number) => Promise<number>;
  onStatus: (status: SaveStatus) => void;
  delayMs?: number;
}

export interface Autosaver {
  schedule: (document: ProjectDocument) => void;
  /** Guarda ya lo pendiente. También sirve para reintentar tras un error. */
  flush: () => Promise<void>;
}

/** Agrupa cambios y los guarda de uno en uno, siempre con la última versión del documento. */
export function createAutosaver({
  revision,
  save,
  onStatus,
  delayMs = 600,
}: AutosaverOptions): Autosaver {
  let pending: ProjectDocument | undefined;
  let timer: ReturnType<typeof setTimeout> | undefined;
  let running: Promise<void> | undefined;
  let conflicted = false;

  const drain = async () => {
    while (pending) {
      const document = pending;
      pending = undefined;
      onStatus('saving');
      try {
        revision = await save(document, revision);
      } catch (error) {
        if (error instanceof RevisionConflictError) {
          conflicted = true;
          pending = undefined;
          onStatus('conflict');
        } else {
          console.error('No se pudo guardar el proyecto', error);
          pending ??= document; // Conserva lo no guardado, salvo que ya haya algo más reciente.
          onStatus('error');
        }
        return;
      }
    }
    onStatus('saved');
  };

  const flush = () => {
    clearTimeout(timer);
    if (running) return running;
    if (!pending || conflicted) return Promise.resolve();
    running = drain().finally(() => {
      running = undefined;
    });
    return running;
  };

  return {
    schedule(document) {
      if (conflicted) return;
      pending = document;
      onStatus('pending');
      clearTimeout(timer);
      timer = setTimeout(() => void flush(), delayMs);
    },
    flush,
  };
}
