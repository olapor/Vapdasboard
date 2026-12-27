import type { RecordingOptions, Size } from '@framecut/engine';
import { copyOf, createTemporaryFile } from '@/data/temporary-files';
import type { TemporaryFile } from '@/data/temporary-files';
import { chooseMimeType, plainType, takeFileName } from './take-format';

export interface Take {
  bytes: () => number;
  /** A partir de aquí, muchos móviles cierran la pestaña. */
  limit: number;
  /** Se resuelve si deja de poder grabar. Lo grabado hasta entonces se puede terminar. */
  failed: Promise<unknown>;
  finish: () => Promise<File>;
  cancel: () => Promise<void>;
}

export interface TakeOptions {
  video: MediaStreamTrack;
  audio: MediaStreamTrack;
  /** El de la imagen que se está viendo, ya girada. */
  size: Size;
  /** Sin extensión: depende del formato. */
  name: string;
}

const MB = 1024 ** 2;
const VIDEO_BITRATE = 8_000_000;
const AUDIO_BITRATE = 128_000;
const CHUNK_MS = 1000;
const STOP_TIMEOUT = 5000;

/**
 * El motor escribe archivos mejores para editar, pero solo se usa donde lee la cámara directamente y
 * puede escribir en disco. En Safari tomaría el sonido desde el hilo principal, a merced de lo que tarde
 * la interfaz, así que allí graba el propio sistema con MediaRecorder.
 */
export async function startTake(options: TakeOptions): Promise<Take> {
  const file = 'MediaStreamTrackProcessor' in globalThis ? await writableFile() : undefined;
  if (file) {
    try {
      return await engineTake(options, file);
    } catch (error) {
      console.error(error);
      await file.discard();
    }
  }
  if (typeof MediaRecorder !== 'undefined') {
    try {
      return mediaRecorderTake(options);
    } catch (error) {
      console.error(error);
    }
  }
  return engineTake(options);
}

/** Algunos navegadores solo escriben en su almacén desde un Worker, y otros no tienen. */
async function writableFile(): Promise<TemporaryFile | undefined> {
  try {
    const file = await createTemporaryFile('grabaciones', 'tmp');
    if ('createWritable' in file.handle) return file;
    await file.discard();
  } catch {
    // Se graba en memoria.
  }
  return undefined;
}

async function engineTake(options: TakeOptions, file?: TemporaryFile): Promise<Take> {
  const { startRecording } = await import('@framecut/engine');
  const { video, audio, size, name } = options;
  const settings: RecordingOptions = {
    video: { track: video, size },
    audio,
    ...(file && { open: () => file.handle.createWritable() }),
  };
  const recording = await startRecording(settings);
  return {
    bytes: recording.bytes,
    limit: file ? Infinity : 256 * MB,
    failed: recording.failed,
    async finish() {
      try {
        const blob = await recording.finish();
        const content = file ? await copyOf(await file.handle.getFile()) : blob;
        if (!content?.size) throw new Error('La grabación está vacía');
        const type = plainType(recording.mimeType);
        return new File([content], `${name}.${recording.extension}`, { type });
      } finally {
        void file?.discard();
      }
    },
    async cancel() {
      await recording.cancel().catch(() => undefined);
      await file?.discard();
    },
  };
}

function mediaRecorderTake({ video, audio, name }: TakeOptions): Take {
  const mimeType = chooseMimeType((type) => MediaRecorder.isTypeSupported(type));
  const recorder = new MediaRecorder(new MediaStream([video, audio]), {
    ...(mimeType && { mimeType }),
    videoBitsPerSecond: VIDEO_BITRATE,
    audioBitsPerSecond: AUDIO_BITRATE,
  });
  const chunks: Blob[] = [];
  let bytes = 0;
  recorder.addEventListener('dataavailable', ({ data }) => {
    if (data.size === 0) return;
    chunks.push(data);
    bytes += data.size;
  });
  const stopped = new Promise<void>((resolve) => {
    recorder.addEventListener('stop', () => resolve());
  });
  const failed = new Promise<unknown>((resolve) => {
    recorder.addEventListener('error', resolve);
    // También se para solo si el sistema corta la cámara.
    recorder.addEventListener('stop', resolve);
  });
  const stop = async () => {
    if (recorder.state !== 'inactive') recorder.stop();
    // Si no avisa, valen los trozos que ya han llegado.
    await Promise.race([stopped, new Promise((resolve) => setTimeout(resolve, STOP_TIMEOUT))]);
  };
  recorder.start(CHUNK_MS);
  return {
    bytes: () => bytes,
    limit: 1024 * MB,
    failed,
    async finish() {
      await stop();
      if (chunks.length === 0) throw new Error('La grabación está vacía');
      const type = plainType(recorder.mimeType || chunks[0]?.type || mimeType || '');
      return new File(chunks, takeFileName(name, type), { type });
    },
    async cancel() {
      await stop();
      chunks.length = 0;
    },
  };
}
