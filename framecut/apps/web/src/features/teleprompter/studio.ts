import { createStore } from 'zustand/vanilla';
import type { StoreApi } from 'zustand/vanilla';
import type { Size } from '@framecut/engine';
import { captureProblem } from '@/features/editor/record/capture';
import type { CaptureProblem } from '@/features/editor/record/capture';
import type { Camera, Facing } from './camera';
import type { Take, TakeOptions } from './take';

/** Por qué ha terminado una toma sin que nadie la parase. Lo grabado está a salvo. */
export type TakeNotice = 'interrupted' | 'long';

export type StudioState =
  | { status: 'script' }
  | { status: 'opening' }
  /** La página está oculta. Al volver, la cámara se abre sola. */
  | { status: 'paused' }
  | { status: 'problem'; problem: CaptureProblem }
  | { status: 'ready'; camera: Camera }
  | { status: 'countdown'; camera: Camera; left: number }
  | { status: 'recording'; camera: Camera; startedAt: number }
  | { status: 'saving' }
  | { status: 'review'; file: File; url: string; notice?: TakeNotice };

export interface Studio {
  store: StoreApi<StudioState>;
  /** Abre la cámara, la misma que antes si no se dice cuál. También sirve para repetir. */
  open: (facing?: Facing) => Promise<void>;
  flip: () => Promise<void>;
  /** Cuenta atrás y a grabar. El tamaño se mira al empezar, por si el móvil se ha girado. */
  begin: (name: string, size: () => Size) => Promise<void>;
  cancelCountdown: () => void;
  finish: () => Promise<void>;
  /** Un vídeo hecho por otro medio, cuando aquí no se puede grabar. */
  review: (file: File) => void;
  backToScript: () => void;
  /** La página se oculta o vuelve a verse. */
  setHidden: (hidden: boolean) => void;
  dispose: () => void;
}

export interface StudioOptions {
  openCamera: (facing: Facing) => Promise<Camera>;
  startTake: (options: TakeOptions) => Promise<Take>;
  keepScreenOn: () => () => void;
}

export const COUNTDOWN = 3;
const SECOND = 1000;
const RELEASE_TIMEOUT = 2000;

const wait = (ms: number) => new Promise<void>((resolve) => setTimeout(resolve, ms));

export function createStudio(options: StudioOptions): Studio {
  const store = createStore<StudioState>(() => ({ status: 'script' }));
  /** Cambia con cada paso: lo que quede pendiente de uno anterior se descarta. */
  let turn = 0;
  let facing: Facing = 'user';
  let hidden = false;
  let camera: Camera | undefined;
  let take: Take | undefined;
  let watch: ReturnType<typeof setInterval> | undefined;
  let releaseScreen: () => void = () => undefined;

  const set = (state: StudioState) => {
    const previous = store.getState();
    store.setState(state, true);
    if (previous.status === 'review') URL.revokeObjectURL(previous.url);
  };

  const letScreenSleep = () => {
    releaseScreen();
    releaseScreen = () => undefined;
  };

  const release = () => {
    clearInterval(watch);
    camera?.release();
    camera = undefined;
    letScreenSleep();
  };

  /** Sale de donde esté. Suelta la cámara y tira la toma que hubiera a medias. */
  const leave = (state: StudioState) => {
    turn++;
    const stale = take;
    take = undefined;
    void stale?.cancel().catch(console.error);
    release();
    set(state);
  };

  const save = async (notice?: TakeNotice) => {
    const finished = take;
    if (!finished) return;
    take = undefined;
    const current = ++turn;
    set({ status: 'saving' });
    try {
      // La cámara se suelta después, porque los últimos fotogramas aún pueden estar en camino. Pero con
      // un límite: si algo se atasca, no puede quedarse encendida.
      const finishing = finished.finish();
      await Promise.race([finishing, wait(RELEASE_TIMEOUT)]);
      if (current === turn) release();
      const file = await finishing;
      if (current !== turn) return;
      set({ status: 'review', file, url: URL.createObjectURL(file), ...(notice && { notice }) });
    } catch (error) {
      console.error(error);
      if (current === turn) leave({ status: 'problem', problem: 'failed' });
    }
  };

  const onLost = () => {
    if (take) void save('interrupted');
    else leave(hidden ? { status: 'paused' } : { status: 'problem', problem: 'busy' });
  };

  const open = async (next: Facing = facing) => {
    facing = next;
    // Primero se suelta la otra: el iPhone no abre dos a la vez.
    leave({ status: 'opening' });
    const current = turn;
    try {
      const opened = await options.openCamera(next);
      if (current !== turn) return opened.release();
      camera = opened;
      if (hidden) return leave({ status: 'paused' });
      opened.onLost(() => {
        if (camera === opened) onLost();
      });
      set({ status: 'ready', camera: opened });
    } catch (error) {
      console.error(error);
      if (current === turn) leave({ status: 'problem', problem: captureProblem(error) });
    }
  };

  return {
    store,
    open,
    flip: () => open(facing === 'user' ? 'environment' : 'user'),

    async begin(name, size) {
      const state = store.getState();
      if (state.status !== 'ready') return;
      const { camera: opened } = state;
      const current = ++turn;
      releaseScreen = options.keepScreenOn();
      for (let left = COUNTDOWN; left > 0; left--) {
        set({ status: 'countdown', camera: opened, left });
        await wait(SECOND);
        if (current !== turn) return;
      }
      try {
        const { video, audio } = opened;
        const started = await options.startTake({ video, audio, size: size(), name });
        if (current !== turn) return void started.cancel().catch(console.error);
        take = started;
        void started.failed.then(() => {
          if (take === started) void save('interrupted');
        });
        watch = setInterval(() => {
          if (started.bytes() > started.limit) void save('long');
        }, SECOND);
        set({ status: 'recording', camera: opened, startedAt: performance.now() });
      } catch (error) {
        console.error(error);
        if (current !== turn) return;
        const unsupported = error instanceof Error && error.name === 'RecordingUnsupportedError';
        leave({
          status: 'problem',
          problem: unsupported ? 'unsupported' : captureProblem(error),
        });
      }
    },

    cancelCountdown() {
      const state = store.getState();
      if (state.status !== 'countdown') return;
      turn++;
      letScreenSleep();
      set({ status: 'ready', camera: state.camera });
    },

    finish: () => save(),
    review: (file) => leave({ status: 'review', file, url: URL.createObjectURL(file) }),
    backToScript: () => leave({ status: 'script' }),

    setHidden(next) {
      hidden = next;
      const { status } = store.getState();
      if (!hidden) {
        if (status === 'paused') void open();
      } else if (status === 'recording') void save('interrupted');
      else if (status === 'ready' || status === 'countdown') leave({ status: 'paused' });
    },

    dispose: () => leave({ status: 'script' }),
  };
}
