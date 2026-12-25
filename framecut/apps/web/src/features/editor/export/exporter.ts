import { createStore } from 'zustand/vanilla';
import type { StoreApi } from 'zustand/vanilla';
import { exportFrameCount } from '@framecut/core';
import type { ExportSettings, ProjectDocument } from '@framecut/core';
import { pageFonts } from '../preview/fonts';
import { openDestination, removeStaleExports } from './destination';
import type { Destination } from './destination';
import { estimateBytes, exportFileName } from './export-options';
import type { ExportFailureCode, ExportRequest, ExportResponse } from './export.worker';
import { createRemainingTime } from './remaining-time';

export type ExportState =
  | { status: 'idle' }
  | {
      status: 'running';
      frames: number;
      total: number;
      /** Aún no se sabe cuando es `undefined`. */
      secondsLeft: number | undefined;
    }
  | {
      status: 'done';
      file: File;
      /** Nombre con el que ya está guardado, si el usuario eligió dónde. */
      savedAs: string | null;
      /** Cómo lo tiene ya el usuario. Con `null`, cerrar la página se lo haría perder. */
      delivery: 'saved' | 'downloaded' | 'shared' | null;
    }
  | { status: 'failed'; code: ExportFailureCode; detail: string };

export interface Exporter {
  store: StoreApi<ExportState>;
  /**
   * Exporta una instantánea del documento: se puede seguir editando. Hay que llamarla en respuesta
   * directa a una pulsación, porque puede preguntar dónde guardar.
   */
  start: (document: ProjectDocument, settings: ExportSettings) => Promise<void>;
  cancel: () => void;
  /** Guarda el resultado en la carpeta de descargas. */
  download: () => void;
  share: () => Promise<void>;
  /** Olvida el resultado o el error, y borra el archivo temporal si no se ha llegado a guardar. */
  dismiss: () => void;
  dispose: () => void;
}

export const isRunning = ({ status }: ExportState) => status === 'running';

/** Lo que se perdería al salir de la página. */
export const isAtRisk = (state: ExportState) =>
  isRunning(state) || (state.status === 'done' && state.delivery === null);

export function createExporter(onRunning: (running: boolean) => void): Exporter {
  const store = createStore<ExportState>(() => ({ status: 'idle' }));
  let worker: Worker | undefined;
  let destination: Destination | undefined;
  /** Hay un cuadro del sistema preguntando dónde guardar. */
  let choosing = false;
  let disposed = false;
  let releaseScreen: () => void = () => undefined;

  /** Termina con lo que haya en marcha. El estado lo pone quien llama. */
  const stop = () => {
    if (!worker) return;
    worker.terminate();
    worker = undefined;
    releaseScreen();
    onRunning(false);
  };
  const discard = () => {
    void destination?.discard();
    destination = undefined;
  };
  const fail = (code: ExportFailureCode, detail = '') => {
    stop();
    discard();
    store.setState({ status: 'failed', code, detail }, true);
  };

  const finish = async (blob: Blob | undefined) => {
    const current = destination;
    if (!current) return;
    stop();
    try {
      const file = await current.file(blob);
      const { savedAs } = current;
      if (destination !== current) return;
      // Ya es del usuario: nada de lo que venga después debe borrarlo.
      if (savedAs !== null) destination = undefined;
      store.setState(
        { status: 'done', file, savedAs, delivery: savedAs === null ? null : 'saved' },
        true,
      );
    } catch (error) {
      console.error(error);
      fail('failed');
    }
  };

  const launch = (request: ExportRequest) => {
    const remaining = createRemainingTime();
    worker = new Worker(new URL('./export.worker.ts', import.meta.url), { type: 'module' });
    worker.onmessage = ({ data }: MessageEvent<ExportResponse>) => {
      if (data.type === 'failed') fail(data.code, data.detail);
      else if (data.type === 'done') void finish(data.blob);
      else {
        const { frames, total } = data;
        const secondsLeft = remaining(frames, total, performance.now());
        store.setState({ status: 'running', frames, total, secondsLeft }, true);
      }
    };
    // El Worker captura sus errores; si aun así cae, suele ser por falta de memoria.
    worker.onerror = (event) => {
      console.error('Ha fallado la exportación', event.message);
      fail('failed');
    };
    worker.postMessage(request);
  };

  const onBeforeUnload = (event: BeforeUnloadEvent) => {
    if (isAtRisk(store.getState())) event.preventDefault();
  };
  window.addEventListener('beforeunload', onBeforeUnload);
  void removeStaleExports();

  const deliver = (delivery: 'downloaded' | 'shared') => {
    const state = store.getState();
    if (state.status === 'done') store.setState({ ...state, delivery }, true);
  };

  return {
    store,
    async start(document, settings) {
      if (choosing || isRunning(store.getState())) return;
      choosing = true;
      const chosen = await openDestination(exportFileName(document.name)).finally(() => {
        choosing = false;
      });
      if (!chosen) return;
      if (disposed) return chosen.discard();
      discard();
      destination = chosen;
      const total = exportFrameCount(document, settings);
      const seconds = (total * settings.frameRate.den) / settings.frameRate.num;
      const { kind } = chosen.target;
      const fits = kind !== 'temporary' || (await hasSpace(estimateBytes(settings, seconds)));
      // Mejor saberlo ahora que tras media hora de espera.
      if (!fits) return fail('storage-full');
      store.setState({ status: 'running', frames: 0, total, secondsLeft: undefined }, true);
      onRunning(true);
      releaseScreen = keepScreenOn();
      launch({ document, settings, target: chosen.target, fonts: pageFonts('Archivo Variable') });
    },
    cancel() {
      if (!isRunning(store.getState())) return;
      stop();
      discard();
      store.setState({ status: 'idle' }, true);
    },
    download() {
      const state = store.getState();
      if (state.status !== 'done') return;
      const link = document.createElement('a');
      const url = URL.createObjectURL(state.file);
      link.href = url;
      link.download = state.file.name;
      link.click();
      // La descarga ya tiene su propia referencia al archivo.
      setTimeout(() => URL.revokeObjectURL(url), 60_000);
      deliver('downloaded');
    },
    async share() {
      const state = store.getState();
      if (state.status !== 'done') return;
      try {
        await navigator.share({ files: [state.file] });
        deliver('shared');
      } catch (error) {
        // Cerrar el menú de compartir no es un error.
        if (!(error instanceof DOMException && error.name === 'AbortError')) throw error;
      }
    },
    dismiss() {
      const state = store.getState();
      if (isRunning(state)) return;
      // Puede estar aún descargándose: si se ha guardado, se borra con la siguiente exportación.
      if (!(state.status === 'done' && state.delivery)) discard();
      store.setState({ status: 'idle' }, true);
    },
    dispose() {
      disposed = true;
      const state = store.getState();
      window.removeEventListener('beforeunload', onBeforeUnload);
      stop();
      if (!(state.status === 'done' && state.delivery)) discard();
    },
  };
}

/** El archivo temporal cuenta en el espacio que el navegador concede a la página. */
async function hasSpace(bytes: number): Promise<boolean> {
  const { quota, usage } = await navigator.storage.estimate();
  return quota === undefined || usage === undefined || quota - usage > bytes;
}

/** Evita que la pantalla se apague, y con ella la exportación en un móvil. */
function keepScreenOn(): () => void {
  if (!('wakeLock' in navigator)) return () => undefined;
  let released = false;
  let lock: WakeLockSentinel | undefined;
  const request = async () => {
    if (document.visibilityState !== 'visible') return;
    try {
      const sentinel = await navigator.wakeLock.request('screen');
      if (released) await sentinel.release();
      else lock = sentinel;
    } catch {
      // Con poca batería el sistema puede negarse. La exportación sigue igual.
    }
  };
  // El sistema lo suelta al ocultar la página.
  document.addEventListener('visibilitychange', request);
  void request();
  return () => {
    released = true;
    document.removeEventListener('visibilitychange', request);
    void lock?.release();
  };
}
