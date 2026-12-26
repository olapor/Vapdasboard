import { createStore } from 'zustand/vanilla';
import type { StoreApi } from 'zustand/vanilla';
import type { Asset } from '@framecut/core';
import { MediaError } from '@framecut/engine';
import type { MediaAnalysis } from '@framecut/engine';
import type { MediaStore } from '@/data/media-store';

export type ImportEntry = { id: string; name: string } & (
  | { status: 'running'; progress: number }
  | { status: 'failed'; error: MediaError }
  /** Importado, pero sin su audio. */
  | { status: 'no-audio'; codec: string }
);

type Analyze = (
  file: File,
  onProgress: (fraction: number) => void,
  signal: AbortSignal,
) => Promise<MediaAnalysis>;

interface ImportJob {
  id: string;
  file: File;
  controller: AbortController;
  onReady: ((asset: Asset) => void) | undefined;
  done: (imported: boolean) => void;
}

interface ImporterOptions {
  analyze: Analyze;
  mediaStore: MediaStore;
  onImported: (asset: Asset) => void;
}

export interface Importer {
  /** En curso o con algo que contar. Los que terminan bien desaparecen de aquí. */
  store: StoreApi<{ entries: readonly ImportEntry[] }>;
  /**
   * Se resuelve cuando terminan todos, y dice si han entrado todos. `onReady` recibe cada recurso en
   * cuanto forma parte del proyecto.
   */
  add: (files: Iterable<File>, onReady?: (asset: Asset) => void) => Promise<boolean>;
  /**
   * Guarda un archivo que pone la propia aplicación y devuelve su recurso, sin añadirlo al proyecto:
   * así entra en el mismo paso del historial que el clip que lo usa. `known` evita analizar lo que se
   * acaba de dibujar.
   */
  prepare: (file: File, known?: MediaAnalysis) => Promise<Asset>;
  /** Cancela una importación en curso o retira un aviso. */
  dismiss: (id: string) => void;
  dispose: () => void;
}

/** Más en paralelo compiten por el mismo decodificador y tardan lo mismo. */
const CONCURRENCY = 2;

export function createImporter({ analyze, mediaStore, onImported }: ImporterOptions): Importer {
  const store = createStore<{ entries: readonly ImportEntry[] }>(() => ({ entries: [] }));
  const queue: ImportJob[] = [];
  const active = new Map<string, AbortController>();

  const update = (id: string, change: (entry: ImportEntry) => ImportEntry) =>
    store.setState(({ entries }) => ({
      entries: entries.map((entry) => (entry.id === id ? change(entry) : entry)),
    }));
  const removeEntry = (id: string) =>
    store.setState(({ entries }) => ({ entries: entries.filter((entry) => entry.id !== id) }));

  const run = async ({ id, file, controller, onReady }: ImportJob): Promise<boolean> => {
    const { signal } = controller;
    try {
      const { asset, thumbnail, peaks, droppedAudioCodec } = await analyze(
        file,
        (progress) => update(id, ({ name }) => ({ id, name, status: 'running', progress })),
        signal,
      );
      signal.throwIfAborted();
      // El archivo se guarda antes que la referencia: si algo falla, no queda un recurso vacío.
      await mediaStore.put({ id, file, thumbnail, peaks });
      signal.throwIfAborted();
      onImported({ ...asset, id });
      onReady?.({ ...asset, id });
      if (droppedAudioCodec) {
        update(id, ({ name }) => ({ id, name, status: 'no-audio', codec: droppedAudioCodec }));
      } else {
        removeEntry(id);
      }
      return true;
    } catch (error) {
      if (signal.aborted) return false;
      if (!(error instanceof MediaError)) console.error(error);
      const known = error instanceof MediaError ? error : new MediaError('damaged');
      update(id, ({ name }) => ({ id, name, status: 'failed', error: known }));
      return false;
    }
  };

  const pump = () => {
    while (active.size < CONCURRENCY) {
      const job = queue.shift();
      if (!job) return;
      active.set(job.id, job.controller);
      void run(job).then((imported) => {
        active.delete(job.id);
        job.done(imported);
        pump();
      });
    }
  };

  return {
    store,
    add(files, onReady) {
      const results: Promise<boolean>[] = [];
      const jobs = [...files].map((file): ImportJob => {
        let done: ImportJob['done'] = () => undefined;
        results.push(
          new Promise((resolve) => {
            done = resolve;
          }),
        );
        return { id: crypto.randomUUID(), file, controller: new AbortController(), onReady, done };
      });
      store.setState(({ entries }) => ({
        entries: [
          ...entries,
          ...jobs.map(({ id, file }) => ({
            id,
            name: file.name,
            status: 'running' as const,
            progress: 0,
          })),
        ],
      }));
      queue.push(...jobs);
      pump();
      return Promise.all(results).then((all) => all.every(Boolean));
    },
    async prepare(file, known) {
      const id = crypto.randomUUID();
      const { signal } = new AbortController();
      const { asset, thumbnail, peaks } = known ?? (await analyze(file, () => undefined, signal));
      await mediaStore.put({ id, file, thumbnail, peaks });
      return { ...asset, id };
    },
    dismiss(id) {
      const waiting = queue.findIndex((job) => job.id === id);
      if (waiting !== -1) queue.splice(waiting, 1)[0]?.done(false);
      active.get(id)?.abort();
      removeEntry(id);
    },
    dispose() {
      queue.length = 0;
      for (const controller of active.values()) controller.abort();
    },
  };
}
