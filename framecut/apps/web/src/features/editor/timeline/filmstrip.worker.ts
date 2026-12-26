import { createFilmstripReader } from '@framecut/engine';
import type { FilmstripReader } from '@framecut/engine';

export interface FilmstripRequest {
  key: string;
  assetId: string;
  file: Blob;
  seconds: number;
  height: number;
}

export interface FilmstripResponse {
  key: string;
  frame: ImageBitmap | null;
}

/** Cada archivo abierto ocupa memoria: basta con los últimos que se están viendo. */
const MAX_OPEN = 4;
const readers = new Map<string, Promise<FilmstripReader>>();

function readerFor({ assetId, file, height }: FilmstripRequest): Promise<FilmstripReader> {
  const reader = readers.get(assetId) ?? createFilmstripReader(file, height);
  readers.delete(assetId);
  readers.set(assetId, reader);
  for (const [id, oldest] of readers) {
    if (readers.size <= MAX_OPEN) break;
    readers.delete(id);
    oldest.then(
      (value) => value.dispose(),
      () => undefined,
    );
  }
  return reader;
}

self.onmessage = async ({ data }: MessageEvent<FilmstripRequest>) => {
  const respond = (frame: ImageBitmap | null) => {
    const response: FilmstripResponse = { key: data.key, frame };
    self.postMessage(response, { transfer: frame ? [frame] : [] });
  };
  try {
    respond(await (await readerFor(data)).frameAt(data.seconds));
  } catch (error) {
    // Sin este fotograma, el clip sigue mostrando su miniatura.
    console.warn(error);
    respond(null);
  }
};
