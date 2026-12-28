import { MediaError } from '@framecut/engine';
import type { Connect } from './database';
import { holdLock } from './locks';

export interface MediaRecord {
  /** La misma clave que el recurso en el documento del proyecto. */
  id: string;
  file: Blob;
  thumbnail: Blob | null;
  peaks: Uint8Array | null;
}

/** Archivos importados. Un proyecto duplicado comparte los del original. */
export interface MediaStore {
  put(record: MediaRecord): Promise<void>;
  get(id: string): Promise<MediaRecord | undefined>;
  /** Borra los archivos que ningún proyecto usa. Solo actúa si no hay ningún editor abierto. */
  collectGarbage(): Promise<void>;
}

const EDITING_LOCK = 'framecut-edicion';

/**
 * Señala que hay un editor abierto. Mientras tanto no se borra ningún archivo, porque «deshacer»
 * puede devolver al proyecto un recurso que el documento guardado ya no menciona.
 */
export const holdEditingLock = () => holdLock(EDITING_LOCK);

/**
 * Sin este permiso, el navegador puede borrar los proyectos si al dispositivo le falta espacio. Se pide
 * al importar, cuando ya hay algo que proteger: algunos navegadores preguntan al usuario.
 */
async function keepOnDevice(): Promise<void> {
  try {
    if (!(await navigator.storage.persisted())) await navigator.storage.persist();
  } catch {
    // No todos los navegadores lo ofrecen. Se guarda igual, sin esa garantía.
  }
}

export function createMediaStore(connect: Connect): MediaStore {
  return {
    async put(record) {
      void keepOnDevice();
      try {
        await (await connect()).put('media', record);
      } catch (error) {
        if (error instanceof DOMException && error.name === 'QuotaExceededError') {
          throw new MediaError('storage-full');
        }
        throw error;
      }
    },

    async get(id) {
      return (await connect()).get('media', id);
    },

    async collectGarbage() {
      await navigator.locks.request(EDITING_LOCK, { ifAvailable: true }, async (lock) => {
        if (!lock) return;
        const tx = (await connect()).transaction(['documents', 'media'], 'readwrite');
        const used = new Set<string>();
        for (const { document } of await tx.objectStore('documents').getAll()) {
          const ids = referencedAssets(document);
          // Un documento ilegible podría recuperarse más adelante: ante la duda, no se borra nada.
          if (!ids) return;
          for (const id of ids) used.add(id);
        }
        const media = tx.objectStore('media');
        for (const id of await media.getAllKeys()) {
          if (!used.has(id)) await media.delete(id);
        }
        await tx.done;
      });
    },
  };
}

function referencedAssets(document: unknown): string[] | undefined {
  if (typeof document !== 'object' || document === null || !('assets' in document))
    return undefined;
  const { assets } = document;
  return typeof assets === 'object' && assets !== null ? Object.keys(assets) : undefined;
}
