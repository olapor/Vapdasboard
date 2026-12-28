import type { ProjectDocument, SpokenWord } from '@framecut/core';
import { audioSegments } from '@framecut/core';
import { openTemporary } from '@/features/editor/export/destination';
import type { Destination } from '@/features/editor/export/destination';
import {
  AUDIO_BITRATE,
  exportFileName,
  presetBitrate,
} from '@/features/editor/export/export-options';
import type {
  ExportFailureCode,
  ExportRequest,
  ExportResponse,
} from '@/features/editor/export/export.worker';
import type { SpeechLanguage } from '@/features/editor/captions/speech-model';
import type {
  TranscribeRequest,
  TranscribeResponse,
} from '@/features/editor/captions/transcribe.worker';
import type { Seen } from './faces/camera';
import type { FacesRequest, FacesResponse } from './faces/faces.worker';
import { pageFonts } from '@/features/editor/preview/fonts';

export class RenderFailure extends Error {
  constructor(
    readonly code: ExportFailureCode,
    readonly detail: string,
  ) {
    super(code);
    this.name = 'RenderFailure';
  }
}

/** Un trabajo en su Worker. Cancelar es terminarlo. */
function inWorker<Response, Result>(
  worker: Worker,
  request: unknown,
  signal: AbortSignal,
  onMessage: (
    response: Response,
    resolve: (result: Result) => void,
    reject: (error: Error) => void,
  ) => void,
): Promise<Result> {
  return new Promise<Result>((resolve, reject) => {
    const abort = () => reject(signal.reason as Error);
    if (signal.aborted) return abort();
    signal.addEventListener('abort', abort, { once: true });
    worker.onmessage = ({ data }: MessageEvent<Response>) => onMessage(data, resolve, reject);
    worker.onerror = (event) => reject(new Error(event.message));
    worker.postMessage(request);
  }).finally(() => worker.terminate());
}

export type ListenProgress =
  { step: 'downloading'; value: number } | { step: 'listening'; value: number };

/** Lo que se dice en el montaje, en segundos de la timeline. */
export function listen(
  document: ProjectDocument,
  { language, precise }: { language: SpeechLanguage; precise: boolean },
  onProgress: (progress: ListenProgress) => void,
  signal: AbortSignal,
): Promise<SpokenWord[]> {
  const request: TranscribeRequest = { segments: audioSegments(document), language, precise };
  return inWorker<TranscribeResponse, SpokenWord[]>(
    new Worker(new URL('../editor/captions/transcribe.worker.ts', import.meta.url), {
      type: 'module',
    }),
    request,
    signal,
    (data, resolve, reject) => {
      if (data.type === 'done') resolve(data.words);
      else if (data.type === 'failed') reject(new Error(data.code));
      else if (data.type === 'downloading') {
        onProgress({ step: 'downloading', value: data.loaded / Math.max(1, data.total) });
      } else if (data.type === 'listening') {
        onProgress({ step: 'listening', value: data.done / Math.max(1, data.total) });
      }
    },
  );
}

/** Las caras que salen en esos tramos del original, en segundos. */
export function lookForFaces(
  request: FacesRequest,
  onProgress: (value: number) => void,
  signal: AbortSignal,
): Promise<Seen> {
  return inWorker<FacesResponse, Seen>(
    new Worker(new URL('./faces/faces.worker.ts', import.meta.url), { type: 'module' }),
    request,
    signal,
    (data, resolve, reject) => {
      if (data.type === 'progress') onProgress(data.value);
      else if (data.type === 'done') resolve(data.seen);
      else reject(new Error(data.detail));
    },
  );
}

export interface Rendered {
  file: File;
  destination: Destination;
}

/** Con otra resolución no se arreglan: repetir solo haría esperar. */
const FINAL: readonly ExportFailureCode[] = [
  ...(['empty', 'fonts', 'source-missing', 'source-unreadable', 'storage-full'] as const),
];
const SMALL_SIDE = 720;

/**
 * Exporta sin preguntar dónde guardarlo. Hay teléfonos que no pueden con el tamaño completo, o que fallan a
 * mitad: entonces se repite más pequeño, que es mejor que quedarse sin vídeo.
 */
export async function render(
  document: ProjectDocument,
  onProgress: (value: number) => void,
  signal: AbortSignal,
): Promise<Rendered> {
  const { width, height } = document.settings;
  try {
    return await renderAt(document, { width, height }, onProgress, signal);
  } catch (error) {
    signal.throwIfAborted();
    const short = Math.min(width, height);
    if (short <= SMALL_SIDE || (error instanceof RenderFailure && FINAL.includes(error.code))) {
      throw error;
    }
    console.error('Se repite con menos resolución', error);
    onProgress(0);
    const even = (value: number) => Math.round((value * SMALL_SIDE) / short / 2) * 2;
    return renderAt(document, { width: even(width), height: even(height) }, onProgress, signal);
  }
}

/** El mismo Worker que usa el editor. */
async function renderAt(
  document: ProjectDocument,
  { width, height }: { width: number; height: number },
  onProgress: (value: number) => void,
  signal: AbortSignal,
): Promise<Rendered> {
  const { frameRate } = document.settings;
  const destination = await openTemporary(exportFileName(document.name), 'mp4');
  const request: ExportRequest = {
    document,
    job: {
      format: 'mp4',
      settings: {
        ...{ width, height, frameRate },
        videoBitrate: presetBitrate({ width, height }, frameRate, 'balanced'),
        audioBitrate: AUDIO_BITRATE.balanced,
      },
    },
    target: destination.target,
    fonts: pageFonts(),
  };
  try {
    const blob = await inWorker<ExportResponse, Blob | undefined>(
      new Worker(new URL('../editor/export/export.worker.ts', import.meta.url), {
        type: 'module',
      }),
      request,
      signal,
      (data, resolve, reject) => {
        if (data.type === 'progress') onProgress(data.frames / Math.max(1, data.total));
        else if (data.type === 'done') resolve(data.blob);
        else reject(new RenderFailure(data.code, data.detail));
      },
    );
    return { file: await destination.file(blob), destination };
  } catch (error) {
    void destination.discard();
    throw error;
  }
}
