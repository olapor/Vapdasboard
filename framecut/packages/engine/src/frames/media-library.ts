import type { Input } from 'mediabunny';
import { LruCache } from '../lru-cache';
import { openMedia } from '../open-media';

/** Busca un archivo importado. `undefined` si ya no está. */
export type LoadMedia = (assetId: string) => Promise<Blob | undefined>;

export type SourceProblemReason =
  /** El archivo no está en el almacén. */
  | 'missing'
  /** Está, pero no se puede leer o decodificar. */
  | 'unreadable';

export interface SourceProblem {
  assetId: string;
  reason: SourceProblemReason;
}

export class SourceError extends Error {
  constructor(
    readonly problem: SourceProblem,
    cause?: unknown,
  ) {
    super(`${problem.reason}: ${problem.assetId}`, { cause });
    this.name = 'SourceError';
  }
}

/** Convierte cualquier fallo de lectura en uno que se pueda explicar. */
export function asSourceError(assetId: string, error: unknown): SourceError {
  return error instanceof SourceError
    ? error
    : new SourceError({ assetId, reason: 'unreadable' }, error);
}

/** Archivos que se recuerdan abiertos. Cada uno guarda en memoria su índice de fotogramas. */
const MAX_OPEN = 24;

/**
 * Abre cada archivo una sola vez y olvida los que llevan más tiempo sin pedirse. No los cierra: un clip
 * largo puede seguir leyéndolos, y cerrarlos lo dejaría en negro. Un archivo olvidado no retiene más
 * que memoria, que se recupera cuando termina su último lector.
 */
export function createMediaLibrary(load: LoadMedia) {
  const inputs = new LruCache<Input>(MAX_OPEN);
  const opening = new Map<string, Promise<Input>>();

  const open = async (assetId: string): Promise<Input> => {
    const file = await blob(assetId);
    const input = openMedia(file);
    inputs.set(assetId, input);
    return input;
  };
  const blob = async (assetId: string): Promise<Blob> => {
    const file = await load(assetId);
    if (!file) throw new SourceError({ assetId, reason: 'missing' });
    return file;
  };

  return {
    blob,
    input(assetId: string): Promise<Input> {
      const ready = inputs.get(assetId);
      if (ready) return Promise.resolve(ready);
      let pending = opening.get(assetId);
      if (!pending) {
        pending = open(assetId).finally(() => opening.delete(assetId));
        opening.set(assetId, pending);
      }
      return pending;
    },
    dispose: () => inputs.clear(),
  };
}

export type MediaLibrary = ReturnType<typeof createMediaLibrary>;
