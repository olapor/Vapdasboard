import { holdLock } from './locks';

/** Carpetas del almacén privado del navegador (OPFS) para archivos a medias. */
export type TemporaryDirectory = 'exportaciones' | 'grabaciones';

export interface TemporaryFile {
  handle: FileSystemFileHandle;
  discard: () => Promise<void>;
}

const lockName = (name: string) => `framecut-temporal-${name}`;

const openDirectory = async (directory: TemporaryDirectory, create: boolean) =>
  (await navigator.storage.getDirectory()).getDirectoryHandle(directory, { create });

/** Falla donde no hay almacén privado, como en las ventanas privadas de algunos navegadores. */
export async function createTemporaryFile(
  directory: TemporaryDirectory,
  extension: string,
): Promise<TemporaryFile> {
  const folder = await openDirectory(directory, true);
  const name = `${crypto.randomUUID()}.${extension}`;
  const release = holdLock(lockName(name));
  try {
    return {
      handle: await folder.getFileHandle(name, { create: true }),
      async discard() {
        await insist(() => folder.removeEntry(name));
        release();
      },
    };
  } catch (error) {
    release();
    throw error;
  }
}

const COPY_CHUNK = 8 * 1024 ** 2;

/**
 * Copia un archivo temporal para que sobreviva a su borrado. Hace falta también para guardarlo en
 * IndexedDB: Chrome guarda una referencia al original, y al borrarlo se perdería. Va por trozos, que el
 * navegador puede llevar al disco: el archivo no llega a estar entero en memoria.
 */
export async function copyOf(file: Blob): Promise<Blob> {
  const chunks: Blob[] = [];
  for (let at = 0; at < file.size; at += COPY_CHUNK) {
    chunks.push(new Blob([await file.slice(at, at + COPY_CHUNK).arrayBuffer()]));
  }
  return new Blob(chunks, { type: file.type });
}

/** Quien estaba escribiendo un archivo, como un Worker recién terminado, tarda un poco en soltarlo. */
export async function insist(remove: () => Promise<void> | undefined): Promise<void> {
  for (let attempt = 0; attempt < 20; attempt++) {
    try {
      await remove();
      return;
    } catch (error) {
      if (error instanceof DOMException && error.name === 'NotFoundError') return;
      await new Promise((resolve) => setTimeout(resolve, 100));
    }
  }
  console.error('No se ha podido borrar un archivo temporal');
}

/** Borra los que dejó una pestaña que se cerró a mitad. Los de otras pestañas abiertas se respetan. */
export async function removeStaleFiles(directory: TemporaryDirectory): Promise<void> {
  try {
    const folder = await openDirectory(directory, false);
    const { held = [] } = await navigator.locks.query();
    const inUse = new Set(held.map((lock) => lock.name));
    for await (const name of folder.keys()) {
      if (!inUse.has(lockName(name))) await folder.removeEntry(name).catch(() => undefined);
    }
  } catch {
    // No hay ninguno, o el navegador no ofrece este almacén.
  }
}
