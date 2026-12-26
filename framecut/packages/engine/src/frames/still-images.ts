import { LruCache } from '../lru-cache';
import type { MediaLibrary } from './media-library';
import { asSourceError } from './media-library';

/** Píxeles de imagen guardados: unos 200 MB. */
const CACHED_PIXELS = 48_000_000;

/** Imágenes del proyecto, reducidas si superan `maxSide`. */
export function createStillImages(library: MediaLibrary, maxSide: number) {
  /** Hasta qué instante de la timeline hace falta cada imagen. */
  const needed = new Map<string, number>();
  const cache = new LruCache<ImageBitmap>(
    CACHED_PIXELS,
    (bitmap) => bitmap.close(),
    (assetId) => needed.has(assetId),
  );
  const loading = new Map<string, Promise<ImageBitmap>>();

  const decode = async (assetId: string): Promise<ImageBitmap> => {
    try {
      const file = await library.blob(assetId);
      const bitmap = await createImageBitmap(file, options);
      const scale = maxSide / Math.max(bitmap.width, bitmap.height);
      const result = scale < 1 ? await reduce(bitmap, scale) : bitmap;
      cache.set(assetId, result, result.width * result.height);
      return result;
    } catch (error) {
      throw asSourceError(assetId, error);
    }
  };

  return {
    /** No libera la imagen, por muchas que haya, hasta que `release` pase de ese instante. */
    need(assetId: string, until: number): void {
      needed.set(assetId, Math.max(until, needed.get(assetId) ?? -Infinity));
    },
    /** Lo que solo hacía falta antes de `time` ya se puede liberar. Sin él, todo. */
    release(time = Infinity): void {
      for (const [assetId, until] of needed) if (until < time) needed.delete(assetId);
    },
    /** La imagen si ya está lista. */
    peek: (assetId: string) => cache.get(assetId),
    get(assetId: string): Promise<ImageBitmap> {
      const ready = cache.get(assetId);
      if (ready) return Promise.resolve(ready);
      let pending = loading.get(assetId);
      if (!pending) {
        pending = decode(assetId).finally(() => loading.delete(assetId));
        loading.set(assetId, pending);
      }
      return pending;
    },
    dispose: () => cache.clear(),
  };
}

const options: ImageBitmapOptions = {
  imageOrientation: 'from-image',
  premultiplyAlpha: 'premultiply',
};

async function reduce(bitmap: ImageBitmap, scale: number): Promise<ImageBitmap> {
  try {
    return await createImageBitmap(bitmap, {
      ...options,
      resizeWidth: Math.max(1, Math.round(bitmap.width * scale)),
      resizeHeight: Math.max(1, Math.round(bitmap.height * scale)),
      resizeQuality: 'high',
    });
  } finally {
    bitmap.close();
  }
}
