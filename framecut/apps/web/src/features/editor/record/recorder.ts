import { createStore } from 'zustand/vanilla';
import type { StoreApi } from 'zustand/vanilla';
import type { Recording, RecordingOptions, Size } from '@framecut/engine';
import { copyOf } from '@/data/temporary-files';
import type { TemporaryFile } from '@/data/temporary-files';
import { captureProblem } from './capture';
import type { Capture, CaptureChoice, CaptureProblem } from './capture';

export type RecorderProblem =
  | CaptureProblem
  /** Se ha cortado a mitad, pero lo grabado hasta entonces está a salvo. */
  | 'interrupted'
  /** No ha entrado en la biblioteca: se ha enviado a las descargas para no perderlo. */
  | 'not-imported';

export type RecorderState =
  | { status: 'closed' }
  | { status: 'choosing'; problem?: RecorderProblem }
  | { status: 'opening'; choice: CaptureChoice }
  | { status: 'ready'; choice: CaptureChoice; capture: Capture }
  | { status: 'countdown'; choice: CaptureChoice; capture: Capture; left: number }
  | { status: 'recording'; choice: CaptureChoice; capture: Capture; startedAt: number }
  | { status: 'saving' };

export interface Recorder {
  store: StoreApi<RecorderState>;
  show: () => void;
  /** Abre los dispositivos. Hay que llamarla en respuesta directa a una pulsación. */
  open: (choice: CaptureChoice) => Promise<void>;
  /** Cuenta atrás y a grabar. `size` es el de la imagen que se está viendo. */
  begin: (name: string, size: Size | undefined) => Promise<void>;
  /** Termina y lleva la grabación a la biblioteca. */
  finish: () => Promise<void>;
  /** Vuelve al principio. Suelta los dispositivos y tira lo que se estuviera grabando. */
  discard: () => void;
  close: () => void;
  dispose: () => void;
}

export interface RecorderOptions {
  openCapture: (choice: CaptureChoice) => Promise<Capture>;
  startRecording: (options: RecordingOptions) => Promise<Recording>;
  /** Falla si no hay almacén privado: entonces se graba en memoria. */
  createFile: (extension: string) => Promise<TemporaryFile>;
  importFile: (file: File) => Promise<boolean>;
  /** Último recurso para no perder una grabación. */
  rescue: (file: File) => void;
  keepScreenOn: () => () => void;
}

export const COUNTDOWN = 3;
const SECOND = 1000;
const RELEASE_TIMEOUT = 2000;
/** En memoria. Más allá, muchos móviles cierran la pestaña. */
const MEMORY_LIMIT = 256 * 1024 ** 2;

const wait = (ms: number) => new Promise<void>((resolve) => setTimeout(resolve, ms));

export function createRecorder(options: RecorderOptions): Recorder {
  const store = createStore<RecorderState>(() => ({ status: 'closed' }));
  const set = (state: RecorderState) => store.setState(state, true);
  /** Cambia con cada paso: lo que quede pendiente de uno anterior se descarta. */
  let turn = 0;
  let capture: Capture | undefined;
  let recording: Recording | undefined;
  let file: TemporaryFile | undefined;
  let fileName = '';
  let watch: ReturnType<typeof setInterval> | undefined;
  let releaseScreen: () => void = () => undefined;

  /** Suelta los dispositivos. Es lo primero en cualquier salida, también si después algo falla. */
  const release = () => {
    clearInterval(watch);
    capture?.release();
    capture = undefined;
    releaseScreen();
    releaseScreen = () => undefined;
  };

  const abandon = () => {
    turn++;
    release();
    const [stale, written] = [recording, file];
    recording = undefined;
    file = undefined;
    void (async () => {
      await stale?.cancel().catch(() => undefined);
      await written?.discard();
    })();
  };

  const fail = (problem: RecorderProblem) => {
    abandon();
    set({ status: 'choosing', problem });
  };

  const save = async (interrupted: boolean) => {
    const [current, written, name] = [recording, file, fileName];
    if (!current) return;
    turn++;
    recording = undefined;
    file = undefined;
    set({ status: 'saving' });
    try {
      // Las pistas se sueltan después, porque los últimos fotogramas aún pueden estar en camino. Pero con
      // un límite: si el codificador se atasca, la cámara no puede quedarse encendida.
      const finishing = current.finish();
      await Promise.race([finishing, wait(RELEASE_TIMEOUT)]).finally(release);
      const blob = await finishing;
      const content = written ? await copyOf(await written.handle.getFile()) : blob;
      void written?.discard();
      if (!content) throw new Error('La grabación está vacía');
      const result = new File([content], `${name}.${current.extension}`, {
        type: current.mimeType,
      });
      const imported = await options.importFile(result);
      if (!imported) {
        options.rescue(result);
        set({ status: 'choosing', problem: 'not-imported' });
        return;
      }
      set(interrupted ? { status: 'choosing', problem: 'interrupted' } : { status: 'closed' });
    } catch (error) {
      console.error(error);
      release();
      await written?.discard();
      set({ status: 'choosing', problem: 'failed' });
    }
  };

  const onEnded = () => {
    const { status } = store.getState();
    if (status === 'recording')
      void save(false); // «Dejar de compartir» es una forma normal de terminar.
    else if (status === 'ready' || status === 'countdown') fail('busy');
  };

  return {
    store,
    show: () => set({ status: 'choosing' }),

    async open(choice) {
      abandon();
      const current = turn;
      set({ status: 'opening', choice });
      try {
        const opened = await options.openCapture(choice);
        // Se ha cerrado la ventana mientras el navegador preguntaba.
        if (current !== turn) return opened.release();
        capture = opened;
        opened.onEnded(() => {
          if (capture === opened) onEnded();
        });
        set({ status: 'ready', choice, capture: opened });
      } catch (error) {
        if (current === turn) fail(captureProblem(error));
      }
    },

    async begin(name, size) {
      const state = store.getState();
      if (state.status !== 'ready') return;
      const { choice, capture: opened } = state;
      const current = ++turn;
      fileName = name;
      for (let left = COUNTDOWN; left > 0; left--) {
        set({ status: 'countdown', choice, capture: opened, left });
        await wait(SECOND);
        if (current !== turn) return;
      }
      let written: TemporaryFile | undefined;
      try {
        const { video, audio } = opened;
        // Se prueba antes de elegir el formato: si no hay almacén, se graba en memoria.
        const probe = await options.createFile('tmp').catch(() => undefined);
        written = probe;
        const started = await options.startRecording({
          ...(video && size && { video: { track: video, size } }),
          ...(audio && { audio }),
          ...(probe && { open: () => probe.handle.createWritable() }),
        });
        if (current !== turn) {
          await started.cancel();
          await written?.discard();
          return;
        }
        recording = started;
        file = written;
        releaseScreen = options.keepScreenOn();
        void started.failed.then((error) => {
          console.error(error);
          if (recording === started) void save(true);
        });
        watch = setInterval(() => {
          if (!file && started.bytes() > MEMORY_LIMIT) void save(true);
        }, SECOND);
        set({ status: 'recording', choice, capture: opened, startedAt: performance.now() });
      } catch (error) {
        console.error(error);
        await written?.discard();
        if (current === turn) {
          fail(isUnsupported(error) ? 'unsupported' : captureProblem(error));
        }
      }
    },

    async finish() {
      if (store.getState().status === 'recording') await save(false);
    },
    discard() {
      if (store.getState().status === 'saving') return;
      abandon();
      set({ status: 'choosing' });
    },
    close() {
      const { status } = store.getState();
      // Cerrar sin querer no debe estropear una toma.
      if (status === 'recording' || status === 'saving') return;
      abandon();
      set({ status: 'closed' });
    },
    dispose() {
      abandon();
      set({ status: 'closed' });
    },
  };
}

/** Por su nombre: así este módulo no arrastra el motor. */
const isUnsupported = (error: unknown) =>
  error instanceof Error && error.name === 'RecordingUnsupportedError';
