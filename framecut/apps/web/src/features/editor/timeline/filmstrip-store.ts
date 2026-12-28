import type { MediaStore } from '@/data/media-store';
import type { FilmstripRequest, FilmstripResponse } from './filmstrip.worker';

/** Alto al que se decodifican, suficiente para una pantalla de doble densidad. */
const FRAME_HEIGHT = 96;
const MAX_FRAMES = 500;

export interface FilmstripStore {
  /** Lo que un clip tiene ahora a la vista. Sustituye a lo que hubiera pedido antes. */
  want: (owner: string, assetId: string, seconds: readonly number[]) => void;
  release: (owner: string) => void;
  /** `null` si ese fotograma no se puede leer. */
  get: (assetId: string, seconds: number) => ImageBitmap | null | undefined;
  subscribe: (listener: () => void) => () => void;
  /** Mientras se reproduce, el decodificador es para el monitor. */
  setPaused: (paused: boolean) => void;
  dispose: () => void;
}

interface Wanted {
  key: string;
  assetId: string;
  seconds: number;
}

const keyOf = (assetId: string, seconds: number) => `${assetId}@${seconds}`;

/** Pide los fotogramas de uno en uno y solo los que siguen a la vista. */
export function createFilmstripStore(mediaStore: MediaStore): FilmstripStore {
  const frames = new Map<string, ImageBitmap | null>();
  const wanted = new Map<string, Wanted[]>();
  const listeners = new Set<() => void>();
  let worker: Worker | undefined;
  let busy = false;
  let paused = false;
  let disposed = false;

  const store = (key: string, frame: ImageBitmap | null) => {
    frames.set(key, frame);
    const inView = new Set([...wanted.values()].flat().map((item) => item.key));
    for (const [oldest, value] of frames) {
      if (frames.size <= MAX_FRAMES) break;
      if (inView.has(oldest)) continue;
      value?.close();
      frames.delete(oldest);
    }
    for (const listener of listeners) listener();
  };

  const next = async () => {
    if (busy || paused || disposed) return;
    let pending: Wanted | undefined;
    for (const list of wanted.values()) {
      pending = list.find(({ key }) => !frames.has(key));
      if (pending) break;
    }
    if (!pending) return;
    busy = true;
    const { key, assetId, seconds } = pending;
    let file: Blob | undefined;
    try {
      file = (await mediaStore.get(assetId))?.file;
    } catch (error) {
      console.error(error);
    }
    if (disposed) return;
    if (!file) {
      busy = false;
      store(key, null);
      void next();
      return;
    }
    worker ??= startWorker();
    const request: FilmstripRequest = { key, assetId, file, seconds, height: FRAME_HEIGHT };
    worker.postMessage(request);
  };

  const startWorker = () => {
    const started = new Worker(new URL('./filmstrip.worker.ts', import.meta.url), {
      type: 'module',
    });
    started.onmessage = ({ data }: MessageEvent<FilmstripResponse>) => {
      busy = false;
      store(data.key, data.frame);
      void next();
    };
    // Si el Worker cae, los clips se quedan con su miniatura; nada más depende de él.
    started.onerror = () => {
      paused = true;
      started.terminate();
    };
    return started;
  };

  return {
    want(owner, assetId, seconds) {
      wanted.set(
        owner,
        seconds.map((time) => ({ key: keyOf(assetId, time), assetId, seconds: time })),
      );
      void next();
    },
    release: (owner) => void wanted.delete(owner),
    get(assetId, seconds) {
      const key = keyOf(assetId, seconds);
      const frame = frames.get(key);
      if (frame !== undefined) {
        // Lo recién usado es lo último que se descarta.
        frames.delete(key);
        frames.set(key, frame);
      }
      return frame;
    },
    subscribe(listener) {
      listeners.add(listener);
      return () => void listeners.delete(listener);
    },
    setPaused(value) {
      paused = value;
      void next();
    },
    dispose() {
      disposed = true;
      worker?.terminate();
      for (const frame of frames.values()) frame?.close();
      frames.clear();
    },
  };
}
