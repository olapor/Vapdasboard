import { createStore } from 'zustand/vanilla';
import type { StoreApi } from 'zustand/vanilla';
import { closeGesture, createEditState, execute, redo, undo } from '@framecut/core';
import type { Command, EditState, ExecuteOptions, ProjectDocument } from '@framecut/core';
import type { MediaStore, ProjectRepository } from '@/data';
import { holdEditingLock } from '@/data/media-store';
import { analyzeInWorker } from '../media/analyze-in-worker';
import { createImporter } from '../media/importer';
import type { Importer } from '../media/importer';
import { createThumbnails } from '../media/thumbnails';
import type { Thumbnails } from '../media/thumbnails';
import { createAutosaver } from './autosaver';
import type { SaveStatus } from './autosaver';

/** Lo que muestra el inspector. No forma parte del proyecto ni del historial. */
export type Selection = { kind: 'asset'; id: string };

export interface EditorState {
  edit: EditState;
  selection: Selection | null;
  saveStatus: SaveStatus;
}

/** Un proyecto abierto: documento, historial y guardado. Es la única vía para modificarlo. */
export interface EditorSession {
  store: StoreApi<EditorState>;
  importer: Importer;
  thumbnails: Thumbnails;
  select: (selection: Selection | null) => void;
  execute: (command: Command, options?: ExecuteOptions) => void;
  closeGesture: () => void;
  undo: () => void;
  redo: () => void;
  saveNow: () => Promise<void>;
  /** Guarda lo pendiente y deja de escuchar eventos de la página. */
  dispose: () => void;
}

export function createEditorSession(
  repository: ProjectRepository,
  mediaStore: MediaStore,
  document: ProjectDocument,
  revision: number,
): EditorSession {
  const store = createStore<EditorState>(() => ({
    edit: createEditState(document),
    selection: null,
    saveStatus: 'saved',
  }));
  const autosaver = createAutosaver({
    revision,
    save: (doc, expected) => repository.save(doc, expected),
    onStatus: (saveStatus) => store.setState({ saveStatus }),
  });

  const update = (edit: EditState) => {
    const previous = store.getState().edit;
    if (edit === previous) return;
    store.setState({ edit });
    if (edit.document !== previous.document) autosaver.schedule(edit.document);
  };

  const run = (command: Command, options?: ExecuteOptions) =>
    update(execute(store.getState().edit, command, options));

  const releaseEditingLock = holdEditingLock();
  const importer = createImporter({
    analyze: analyzeInWorker,
    mediaStore,
    onImported: (asset) => run({ type: 'assets.add', payload: { assets: [asset] } }),
  });
  const thumbnails = createThumbnails(mediaStore);

  const onVisibilityChange = () => {
    if (window.document.visibilityState === 'hidden') void autosaver.flush();
  };
  const onBeforeUnload = (event: BeforeUnloadEvent) => {
    // Solo se interrumpe la salida si hay cambios que no se han podido guardar.
    if (store.getState().saveStatus === 'error') event.preventDefault();
  };
  window.document.addEventListener('visibilitychange', onVisibilityChange);
  window.addEventListener('beforeunload', onBeforeUnload);

  return {
    store,
    importer,
    thumbnails,
    select: (selection) => store.setState({ selection }),
    execute: run,
    closeGesture: () => update(closeGesture(store.getState().edit)),
    undo: () => update(undo(store.getState().edit)),
    redo: () => update(redo(store.getState().edit)),
    saveNow: () => autosaver.flush(),
    dispose() {
      window.document.removeEventListener('visibilitychange', onVisibilityChange);
      window.removeEventListener('beforeunload', onBeforeUnload);
      importer.dispose();
      thumbnails.dispose();
      // Los archivos siguen protegidos hasta que el documento que los menciona está guardado.
      void autosaver.flush().finally(releaseEditingLock);
    },
  };
}
