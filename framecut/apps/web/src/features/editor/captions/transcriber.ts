import { createStore } from 'zustand/vanilla';
import type { StoreApi } from 'zustand/vanilla';
import { audioSegments, transcriptCues } from '@framecut/core';
import type { CaptionLength, Cue, ProjectDocument } from '@framecut/core';
import { createRemainingTime } from '../export/remaining-time';
import type { SpeechLanguage } from './speech-model';
import type { TranscribeFailure, TranscribeRequest, TranscribeResponse } from './transcribe.worker';

export type TranscriberState =
  | { status: 'idle' }
  | { status: 'downloading'; loaded: number; total: number }
  | { status: 'preparing' }
  | { status: 'listening'; done: number; total: number; secondsLeft: number | undefined }
  | { status: 'failed'; code: TranscribeFailure | 'silence' };

export interface Transcriber {
  store: StoreApi<TranscriberState>;
  /** Escucha el proyecto tal como está ahora: se puede seguir editando. `name` sale en el aviso final. */
  start: (language: SpeechLanguage, length: CaptionLength, name: string) => void;
  cancel: () => void;
  dismiss: () => void;
  dispose: () => void;
}

interface TranscriberOptions {
  document: () => ProjectDocument;
  place: (name: string, cues: readonly Cue[]) => boolean;
  keepScreenOn: () => () => void;
  createWorker?: () => Worker;
}

export const isTranscribing = ({ status }: TranscriberState) =>
  status !== 'idle' && status !== 'failed';

export function createTranscriber({
  document,
  place,
  keepScreenOn,
  createWorker = () =>
    new Worker(new URL('./transcribe.worker.ts', import.meta.url), { type: 'module' }),
}: TranscriberOptions): Transcriber {
  const store = createStore<TranscriberState>(() => ({ status: 'idle' }));
  let worker: Worker | undefined;
  let releaseScreen: () => void = () => undefined;

  /** Al cerrar el Worker se libera toda la memoria del modelo, que no es poca. */
  const stop = (state: TranscriberState) => {
    worker?.terminate();
    worker = undefined;
    releaseScreen();
    releaseScreen = () => undefined;
    store.setState(state, true);
  };

  return {
    store,
    start(language, length, name) {
      const segments = audioSegments(document());
      if (worker || segments.length === 0) return;
      const remaining = createRemainingTime();
      store.setState({ status: 'preparing' }, true);
      releaseScreen = keepScreenOn();
      worker = createWorker();
      worker.onmessage = ({ data }: MessageEvent<TranscribeResponse>) => {
        switch (data.type) {
          case 'downloading':
            store.setState({ status: 'downloading', loaded: data.loaded, total: data.total }, true);
            break;
          case 'preparing':
            store.setState({ status: 'preparing' }, true);
            break;
          case 'listening': {
            const secondsLeft = remaining(data.done, data.total, performance.now());
            store.setState(
              { status: 'listening', done: data.done, total: data.total, secondsLeft },
              true,
            );
            break;
          }
          case 'done':
            stop({ status: 'idle' });
            if (!place(name, transcriptCues(data.words, length))) {
              store.setState({ status: 'failed', code: 'silence' }, true);
            }
            break;
          case 'failed':
            stop({ status: 'failed', code: data.code });
        }
      };
      worker.onerror = (event) => {
        console.error('Han fallado los subtítulos automáticos', event.message);
        stop({ status: 'failed', code: 'failed' });
      };
      worker.postMessage({ segments, language } satisfies TranscribeRequest);
    },
    cancel: () => stop({ status: 'idle' }),
    dismiss() {
      if (!worker) store.setState({ status: 'idle' }, true);
    },
    dispose: () => stop({ status: 'idle' }),
  };
}
