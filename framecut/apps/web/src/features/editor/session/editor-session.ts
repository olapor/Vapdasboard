import { createStore } from 'zustand/vanilla';
import type { StoreApi } from 'zustand/vanilla';
import { closeGesture, createEditState, execute, redo, undo } from '@framecut/core';
import type { Command, EditState, ExecuteOptions, ProjectDocument } from '@framecut/core';
import type { ProjectRepository } from '@/data';
import { createAutosaver } from './autosaver';
import type { SaveStatus } from './autosaver';

export interface EditorState {
  edit: EditState;
  saveStatus: SaveStatus;
}

/** Un proyecto abierto: documento, historial y guardado. Es la única vía para modificarlo. */
export interface EditorSession {
  store: StoreApi<EditorState>;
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
  document: ProjectDocument,
  revision: number,
): EditorSession {
  const store = createStore<EditorState>(() => ({
    edit: createEditState(document),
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
    execute: (command, options) => update(execute(store.getState().edit, command, options)),
    closeGesture: () => update(closeGesture(store.getState().edit)),
    undo: () => update(undo(store.getState().edit)),
    redo: () => update(redo(store.getState().edit)),
    saveNow: () => autosaver.flush(),
    dispose() {
      window.document.removeEventListener('visibilitychange', onVisibilityChange);
      window.removeEventListener('beforeunload', onBeforeUnload);
      void autosaver.flush();
    },
  };
}
