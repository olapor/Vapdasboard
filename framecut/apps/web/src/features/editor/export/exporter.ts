import { createStore } from 'zustand/vanilla';
import { download } from '@/ui/download';
import { keepScreenOn } from '@/ui/keep-screen-on';
import type { StoreApi } from 'zustand/vanilla';
import { exportFrameCount, gifFrameCount } from '@framecut/core';
import type { ProjectDocument } from '@framecut/core';
import { pageFonts } from '../preview/fonts';
import { openDestination, removeStaleExports } from './destination';
import type { Destination, ExportFormat } from './destination';
import { estimateBytes, estimateGifBytes, exportFileName } from './export-options';
import type { ExportFailureCode, ExportJob, ExportRequest, ExportResponse } from './export.worker';
import { createRemainingTime } from './remaining-time';

export type ExportState =
  | { status: 'idle' }
  | {
      status: 'running';
      format: ExportFormat;
      frames: number;
      total: number;
      /** Aún no se sabe cuando es `undefined`. */
      secondsLeft: number | undefined;
    }
  | {
      status: 'done';
      format: ExportFormat;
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
  start: (document: ProjectDocument, job: ExportJob) => Promise<void>;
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

  const finish = async (format: ExportFormat, blob: Blob | undefined) => {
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
        { status: 'done', format, file, savedAs, delivery: savedAs === null ? null : 'saved' },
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
      else if (data.type === 'done') void finish(request.job.format, data.blob);
      else {
        const { frames, total } = data;
        const secondsLeft = remaining(frames, total, performance.now());
        const { format } = request.job;
        store.setState({ status: 'running', format, frames, total, secondsLeft }, true);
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
    async start(document, job) {
      const { format } = job;
      if (choosing || isRunning(store.getState())) return;
      choosing = true;
      const chosen = await openDestination(exportFileName(document.name, format), format).finally(
        () => {
          choosing = false;
        },
      );
      if (!chosen) return;
      if (disposed) return chosen.discard();
      discard();
      destination = chosen;
      const { total, bytes } = measure(document, job);
      const { kind } = chosen.target;
      const fits = kind !== 'temporary' || (await hasSpace(bytes));
      // Mejor saberlo ahora que tras media hora de espera.
      if (!fits) return fail('storage-full');
      store.setState({ status: 'running', format, frames: 0, total, secondsLeft: undefined }, true);
      onRunning(true);
      releaseScreen = keepScreenOn();
      launch({ document, job, target: chosen.target, fonts: pageFonts() });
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
      download(state.file, state.file.name);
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

/** Fotogramas y peso previsto. */
function measure(document: ProjectDocument, job: ExportJob) {
  if (job.format === 'gif') {
    const total = gifFrameCount(document, job.settings);
    return { total, bytes: estimateGifBytes(job.settings, total) };
  }
  const { frameRate } = job.settings;
  const total = exportFrameCount(document, job.settings);
  const seconds = (total * frameRate.den) / frameRate.num;
  return { total, bytes: estimateBytes(job.settings, seconds) };
}

/** El archivo temporal cuenta en el espacio que el navegador concede a la página. */
async function hasSpace(bytes: number): Promise<boolean> {
  const { quota, usage } = await navigator.storage.estimate();
  return quota === undefined || usage === undefined || quota - usage > bytes;
}
