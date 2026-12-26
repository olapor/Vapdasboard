import type { MediaStore } from '@/data/media-store';

export type Thumbnail = { status: 'ok'; url: string | null } | { status: 'missing' };

/** Miniaturas y ondas del proyecto abierto. Se leen una vez y se liberan al cerrarlo. */
export interface MediaCache {
  thumbnail: (assetId: string) => Promise<Thumbnail>;
  peaks: (assetId: string) => Promise<Uint8Array | null>;
  /** El archivo original, o `undefined` si ya no está. */
  file: (assetId: string) => Promise<Blob | undefined>;
  dispose: () => void;
}

export function createMediaCache(mediaStore: MediaStore): MediaCache {
  const urls: string[] = [];
  return {
    thumbnail: remember(async (assetId) => {
      const record = await mediaStore.get(assetId);
      if (!record) return { status: 'missing' };
      if (!record.thumbnail) return { status: 'ok', url: null };
      const url = URL.createObjectURL(record.thumbnail);
      urls.push(url);
      return { status: 'ok', url };
    }),
    peaks: remember(async (assetId) => (await mediaStore.get(assetId))?.peaks ?? null),
    file: async (assetId) => (await mediaStore.get(assetId))?.file,
    dispose() {
      for (const url of urls) URL.revokeObjectURL(url);
    },
  };
}

function remember<T>(load: (id: string) => Promise<T>): (id: string) => Promise<T> {
  const cache = new Map<string, Promise<T>>();
  return (id) => {
    let value = cache.get(id);
    if (!value) {
      value = load(id);
      cache.set(id, value);
      // Un fallo puntual de lectura no debe quedar grabado.
      value.catch(() => cache.delete(id));
    }
    return value;
  };
}
