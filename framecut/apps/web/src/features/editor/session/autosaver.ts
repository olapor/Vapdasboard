import type { ProjectDocument } from '@framecut/core';
import { RevisionConflictError } from '@/data/project-repository';
import type { Unsaved } from '@/data/rescue';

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
  /** Lo que se perdería si la página se cerrase ahora mismo. */
  unsaved: () => Unsaved | undefined;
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
  let writing: ProjectDocument | undefined;
  let conflicted = false;

  const drain = async () => {
    while (pending) {
      const document = pending;
      pending = undefined;
      writing = document;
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
      } finally {
        writing = undefined;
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
    unsaved() {
      const document = pending ?? writing;
      if (!document || conflicted) return undefined;
      // Un guardado a medias puede acabar llegando o no.
      return { document, revisions: writing ? [revision, revision + 1] : [revision] };
    },
  };
}
