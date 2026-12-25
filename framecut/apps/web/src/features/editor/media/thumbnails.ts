import type { MediaStore } from '@/data/media-store';

export type Thumbnail = { status: 'ok'; url: string | null } | { status: 'missing' };

/** Miniaturas del proyecto abierto. Cada una se lee una vez y se libera al cerrarlo. */
export interface Thumbnails {
  load: (assetId: string) => Promise<Thumbnail>;
  dispose: () => void;
}

export function createThumbnails(mediaStore: MediaStore): Thumbnails {
  const cache = new Map<string, Promise<Thumbnail>>();
  const urls: string[] = [];
  return {
    load(assetId) {
      let thumbnail = cache.get(assetId);
      if (!thumbnail) {
        thumbnail = mediaStore.get(assetId).then((record) => {
          if (!record) return { status: 'missing' };
          if (!record.thumbnail) return { status: 'ok', url: null };
          const url = URL.createObjectURL(record.thumbnail);
          urls.push(url);
          return { status: 'ok', url };
        });
        cache.set(assetId, thumbnail);
      }
      return thumbnail;
    },
    dispose() {
      for (const url of urls) URL.revokeObjectURL(url);
    },
  };
}
