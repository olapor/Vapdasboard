import { createStore } from 'zustand/vanilla';
import type { StoreApi } from 'zustand/vanilla';
import { closeGesture, createEditState, execute, redo, snapToFrame, undo } from '@framecut/core';
import type { Command, EditState, ExecuteOptions, ProjectDocument } from '@framecut/core';
import type { MediaStore, ProjectRepository } from '@/data';
import { holdEditingLock } from '@/data/media-store';
import { createExporter } from '../export/exporter';
import type { Exporter } from '../export/exporter';
import { analyzeInWorker } from '../media/analyze-in-worker';
import { createImporter } from '../media/importer';
import type { Importer } from '../media/importer';
import { createMediaCache } from '../media/media-cache';
import type { MediaCache } from '../media/media-cache';
import { createPlayback } from '../preview/playback';
import type { Playback } from '../preview/playback';
import { DEFAULT_ZOOM, maxZoom, MIN_ZOOM } from '../timeline/scale';
import { createAutosaver } from './autosaver';
import type { SaveStatus } from './autosaver';

/** Lo que muestra el inspector. No forma parte del proyecto ni del historial. */
export type Selection =
  | { kind: 'asset'; id: string }
  | { kind: 'clips'; ids: string[] }
  /** La que sale de este clip. */
  | { kind: 'transition'; from: string };

export interface EditorState {
  edit: EditState;
  /** Resultado provisional de un arrastre en curso. Se muestra, pero no se guarda. */
  preview: ProjectDocument | null;
  selection: Selection | null;
  /** Instante mostrado, en flicks. Siempre al principio de un fotograma. */
  playhead: number;
  playing: boolean;
  /** Píxeles por segundo de la timeline. */
  zoom: number;
  snapping: boolean;
  /** Recurso que se está arrastrando desde la biblioteca. */
  draggedAssetId: string | null;
  saveStatus: SaveStatus;
}

/** Un proyecto abierto: documento, historial y guardado. Es la única vía para modificarlo. */
export interface EditorSession {
  store: StoreApi<EditorState>;
  importer: Importer;
  media: MediaCache;
  playback: Playback;
  exporter: Exporter;
  select: (selection: Selection | null) => void;
  seek: (time: number) => void;
  setZoom: (zoom: number) => void;
  toggleSnapping: () => void;
  /** Muestra lo que haría un comando sin aplicarlo. `null` vuelve al documento real. */
  preview: (command: Command | null) => void;
  setDraggedAsset: (assetId: string | null) => void;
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
    preview: null,
    selection: null,
    playhead: 0,
    playing: false,
    zoom: DEFAULT_ZOOM,
    snapping: true,
    draggedAssetId: null,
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
    // Cambiar los fps mueve la rejilla: el cabezal debe seguir al principio de un fotograma.
    const playhead = snapToFrame(store.getState().playhead, edit.document.settings.frameRate);
    store.setState({ edit, preview: null, playhead });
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
  const media = createMediaCache(mediaStore);
  const playback = createPlayback(store);
  const exporter = createExporter(playback.setHeld);
  const frameRate = () => store.getState().edit.document.settings.frameRate;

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
    media,
    playback,
    exporter,
    select: (selection) => store.setState({ selection }),
    seek(time) {
      store.setState({ playhead: Math.max(0, snapToFrame(time, frameRate())) });
      playback.relocate();
    },
    setZoom: (zoom) =>
      store.setState({ zoom: Math.min(maxZoom(frameRate()), Math.max(MIN_ZOOM, zoom)) }),
    toggleSnapping: () => store.setState(({ snapping }) => ({ snapping: !snapping })),
    preview: (command) =>
      store.setState(({ edit }) => ({
        preview: command ? execute(edit, command).document : null,
      })),
    setDraggedAsset: (draggedAssetId) => store.setState({ draggedAssetId }),
    execute: run,
    closeGesture: () => update(closeGesture(store.getState().edit)),
    undo: () => update(undo(store.getState().edit)),
    redo: () => update(redo(store.getState().edit)),
    saveNow: () => autosaver.flush(),
    dispose() {
      window.document.removeEventListener('visibilitychange', onVisibilityChange);
      window.removeEventListener('beforeunload', onBeforeUnload);
      importer.dispose();
      media.dispose();
      exporter.dispose();
      playback.dispose();
      // Los archivos siguen protegidos hasta que el documento que los menciona está guardado.
      void autosaver.flush().finally(releaseEditingLock);
    },
  };
}
