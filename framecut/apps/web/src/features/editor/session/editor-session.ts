import { createStore } from 'zustand/vanilla';
import type { StoreApi } from 'zustand/vanilla';
import {
  closeGesture,
  createEditState,
  duplicateProject,
  execute,
  redo,
  snapToFrame,
  undo,
} from '@framecut/core';
import type { Command, EditState, ExecuteOptions, ProjectDocument } from '@framecut/core';
import type { MediaStore, ProjectRepository } from '@/data';
import { holdLock, isHeldTwice } from '@/data/locks';
import { holdEditingLock } from '@/data/media-store';
import { forgetUnsaved, keepUnsaved } from '@/data/rescue';
import { createTemporaryFile, removeStaleFiles } from '@/data/temporary-files';
import { download } from '@/ui/download';
import { keepScreenOn } from '@/ui/keep-screen-on';
import { createExporter } from '../export/exporter';
import type { Exporter } from '../export/exporter';
import { createSubtitleImporter } from '../captions/subtitle-importer';
import type { SubtitleImporter } from '../captions/subtitle-importer';
import { createTranscriber } from '../captions/transcriber';
import type { Transcriber } from '../captions/transcriber';
import { analyzeInWorker } from '../media/analyze-in-worker';
import { createImporter } from '../media/importer';
import type { Importer } from '../media/importer';
import { ALL_ASSETS } from '../media/library';
import type { LibraryView } from '../media/library';
import { createMediaCache } from '../media/media-cache';
import type { MediaCache } from '../media/media-cache';
import { createPlayback } from '../preview/playback';
import type { Playback } from '../preview/playback';
import { createFilmstripStore } from '../timeline/filmstrip-store';
import type { FilmstripStore } from '../timeline/filmstrip-store';
import { openCapture } from '../record/capture';
import { createRecorder } from '../record/recorder';
import type { Recorder } from '../record/recorder';
import { DEFAULT_ZOOM, maxZoom, MIN_ZOOM } from '../timeline/scale';
import { createAutosaver } from './autosaver';
import type { SaveStatus } from './autosaver';

/** Lo que muestra el inspector. No forma parte del proyecto ni del historial. */
export type Selection =
  | { kind: 'asset'; id: string }
  | { kind: 'clips'; ids: string[] }
  /** La que sale de este clip. */
  | { kind: 'transition'; from: string };

/** Lo que se hace al soltar algo de un catálogo sobre la timeline. */
export type LibraryDrop = (point: { time: number; clipId: string | undefined }) => void;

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
  /** Elemento de un catálogo que se está arrastrando. */
  libraryDrop: LibraryDrop | null;
  saveStatus: SaveStatus;
  /** El mismo proyecto está abierto en otra pestaña. */
  openElsewhere: boolean;
}

/** Un proyecto abierto: documento, historial y guardado. Es la única vía para modificarlo. */
export interface EditorSession {
  store: StoreApi<EditorState>;
  importer: Importer;
  /** Qué se ve en la biblioteca. Se conserva al cambiar de pestaña, no al cerrar el proyecto. */
  library: StoreApi<LibraryView>;
  subtitles: SubtitleImporter;
  transcriber: Transcriber;
  media: MediaCache;
  filmstrip: FilmstripStore;
  playback: Playback;
  exporter: Exporter;
  recorder: Recorder;
  /** Parte visible de la timeline. En un teléfono desaparece al cambiar de pestaña. */
  timelineScroll: { left: number; top: number };
  rememberScroll: (left: number, top: number) => void;
  select: (selection: Selection | null) => void;
  seek: (time: number) => void;
  setZoom: (zoom: number) => void;
  toggleSnapping: () => void;
  /** Muestra lo que haría un comando sin aplicarlo. `null` vuelve al documento real. */
  preview: (command: Command | null) => void;
  setDraggedAsset: (assetId: string | null) => void;
  setLibraryDrop: (drop: LibraryDrop | null) => void;
  execute: (command: Command, options?: ExecuteOptions) => void;
  closeGesture: () => void;
  undo: () => void;
  redo: () => void;
  saveNow: () => Promise<void>;
  /** Crea un proyecto con lo que hay ahora en pantalla y devuelve su identificador. */
  saveAsCopy: (name: string) => Promise<string>;
  dismissOpenElsewhere: () => void;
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
    libraryDrop: null,
    saveStatus: 'saved',
    openElsewhere: false,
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
  const projectLock = `framecut-proyecto-${document.id}`;
  const releaseProjectLock = holdLock(projectLock);
  void isHeldTwice(projectLock).then((openElsewhere) => store.setState({ openElsewhere }));
  const importer = createImporter({
    analyze: analyzeInWorker,
    mediaStore,
    onImported: (asset) => run({ type: 'assets.add', payload: { assets: [asset] } }),
  });
  const subtitles = createSubtitleImporter({
    document: () => store.getState().edit.document,
    execute: run,
    onImported: (clipId) => store.setState({ selection: { kind: 'clips', ids: [clipId] } }),
  });
  const transcriber = createTranscriber({
    document: () => store.getState().edit.document,
    place: subtitles.place,
    keepScreenOn,
  });
  const media = createMediaCache(mediaStore);
  const filmstrip = createFilmstripStore(mediaStore);
  store.subscribe((state, previous) => {
    if (state.playing !== previous.playing) filmstrip.setPaused(state.playing);
  });
  const playback = createPlayback(store);
  const exporter = createExporter(playback.setHeld);
  const recorder = createRecorder({
    openCapture,
    startRecording: async (options) => (await import('@framecut/engine')).startRecording(options),
    async createFile(extension) {
      const file = await createTemporaryFile('grabaciones', extension);
      if ('createWritable' in file.handle) return file;
      await file.discard();
      throw new Error('Este navegador solo escribe en su almacén desde un Worker');
    },
    importFile: (file) => importer.add([file]),
    rescue: (file) => download(file, file.name),
    keepScreenOn,
  });
  void removeStaleFiles('grabaciones');
  const frameRate = () => store.getState().edit.document.settings.frameRate;

  const timelineScroll = { left: 0, top: 0 };

  const onVisibilityChange = () => {
    if (window.document.visibilityState === 'hidden') void autosaver.flush();
  };
  const onBeforeUnload = (event: BeforeUnloadEvent) => {
    // Lo pendiente de guardar se recupera al volver. Se pregunta solo por lo que se perdería.
    const importing = importer.store.getState().entries.some(({ status }) => status === 'running');
    const unsaved = autosaver.unsaved();
    const recording = ['recording', 'saving'].includes(recorder.store.getState().status);
    if (
      importing ||
      recording ||
      store.getState().saveStatus === 'conflict' ||
      (unsaved && !keepUnsaved(unsaved))
    ) {
      event.preventDefault();
    }
  };
  const onPageHide = () => {
    const unsaved = autosaver.unsaved();
    if (unsaved) keepUnsaved(unsaved);
    else forgetUnsaved(document.id);
  };
  // La página sigue viva, con sus cambios: aquí no hay nada que recuperar.
  const onPageShow = () => forgetUnsaved(document.id);
  window.document.addEventListener('visibilitychange', onVisibilityChange);
  window.addEventListener('beforeunload', onBeforeUnload);
  window.addEventListener('pagehide', onPageHide);
  window.addEventListener('pageshow', onPageShow);

  return {
    store,
    importer,
    library: createStore<LibraryView>(() => ALL_ASSETS),
    subtitles,
    transcriber,
    media,
    filmstrip,
    playback,
    exporter,
    recorder,
    timelineScroll,
    rememberScroll: (left, top) => void Object.assign(timelineScroll, { left, top }),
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
    setLibraryDrop: (libraryDrop) => store.setState({ libraryDrop }),
    execute: run,
    closeGesture: () => update(closeGesture(store.getState().edit)),
    undo: () => update(undo(store.getState().edit)),
    redo: () => update(redo(store.getState().edit)),
    saveNow: () => autosaver.flush(),
    async saveAsCopy(name) {
      const copy = duplicateProject(store.getState().edit.document, name, {
        createId: () => crypto.randomUUID(),
        now: new Date(),
      });
      await repository.create(copy);
      return copy.id;
    },
    dismissOpenElsewhere: () => store.setState({ openElsewhere: false }),
    dispose() {
      window.document.removeEventListener('visibilitychange', onVisibilityChange);
      window.removeEventListener('beforeunload', onBeforeUnload);
      window.removeEventListener('pagehide', onPageHide);
      window.removeEventListener('pageshow', onPageShow);
      releaseProjectLock();
      importer.dispose();
      media.dispose();
      filmstrip.dispose();
      exporter.dispose();
      recorder.dispose();
      transcriber.dispose();
      playback.dispose();
      // Los archivos siguen protegidos hasta que el documento que los menciona está guardado.
      void autosaver.flush().finally(releaseEditingLock);
    },
  };
}
