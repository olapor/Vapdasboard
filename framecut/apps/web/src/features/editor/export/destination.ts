import type { StreamTargetChunk } from '@framecut/engine';
import { holdLock } from '@/data/locks';

/** Dónde escribe el Worker de exportación. */
export type ExportTarget =
  /** Archivo elegido por el usuario. */
  | { kind: 'file'; handle: FileSystemFileHandle }
  /** Archivo temporal del propio navegador, que después se descarga. */
  | { kind: 'temporary'; handle: FileSystemFileHandle }
  /** Último recurso, con límite. */
  | { kind: 'memory' };

export interface Destination {
  target: ExportTarget;
  /** Nombre definitivo si el usuario ya ha elegido dónde guardarlo. */
  savedAs: string | null;
  /** El resultado, sin cargarlo en memoria. */
  file: (blob: Blob | undefined) => Promise<File>;
  /** Borra lo escrito. */
  discard: () => Promise<void>;
}

/** Máximo que se guarda en memoria. Más allá, muchos móviles cierran la pestaña. */
export const MEMORY_LIMIT = 256 * 1024 ** 2;

const MP4 = 'video/mp4';
const DIRECTORY = 'exportaciones';
const lockName = (name: string) => `framecut-exportacion-${name}`;

interface SaveFilePicker {
  showSaveFilePicker?: (options: {
    suggestedName: string;
    types: { accept: Record<string, string[]> }[];
  }) => Promise<FileSystemFileHandle>;
}

/**
 * Elige el destino. Hay que llamarla en respuesta directa a una pulsación: puede preguntar dónde
 * guardar. Devuelve `undefined` si el usuario se echa atrás.
 */
export async function openDestination(fileName: string): Promise<Destination | undefined> {
  const { showSaveFilePicker } = window as SaveFilePicker;
  if (showSaveFilePicker) {
    try {
      const types = [{ accept: { [MP4]: ['.mp4'] } }];
      return await chosenFile(
        await showSaveFilePicker.call(window, { suggestedName: fileName, types }),
      );
    } catch (error) {
      if (error instanceof DOMException && error.name === 'AbortError') return undefined;
      console.error(error); // Una política lo impide: queda el archivo temporal.
    }
  }
  try {
    return await temporaryFile(fileName);
  } catch (error) {
    console.error(error); // Ventanas privadas de algunos navegadores.
    return {
      target: { kind: 'memory' },
      savedAs: null,
      file: (blob) => Promise.resolve(new File(blob ? [blob] : [], fileName, { type: MP4 })),
      discard: () => Promise.resolve(),
    };
  }
}

async function chosenFile(handle: FileSystemFileHandle): Promise<Destination> {
  // Si el usuario ha elegido uno que ya tenía contenido, cancelar no debe borrárselo.
  const isNew = (await handle.getFile()).size === 0;
  const removable = handle as FileSystemFileHandle & { remove?: () => Promise<void> };
  return {
    target: { kind: 'file', handle },
    savedAs: handle.name,
    file: () => handle.getFile(),
    async discard() {
      if (isNew && removable.remove) await insist(() => removable.remove?.());
    },
  };
}

async function temporaryFile(fileName: string): Promise<Destination> {
  const directory = await exportsDirectory(true);
  const name = `${crypto.randomUUID()}.mp4`;
  const release = holdLock(lockName(name));
  try {
    const handle = await directory.getFileHandle(name, { create: true });
    return {
      target: { kind: 'temporary', handle },
      savedAs: null,
      file: async () => new File([await handle.getFile()], fileName, { type: MP4 }),
      async discard() {
        await insist(() => directory.removeEntry(name));
        release();
      },
    };
  } catch (error) {
    release();
    throw error;
  }
}

const exportsDirectory = async (create: boolean) =>
  (await navigator.storage.getDirectory()).getDirectoryHandle(DIRECTORY, { create });

/** Al terminar un Worker, el navegador tarda un poco en soltar el archivo que estaba escribiendo. */
async function insist(remove: () => Promise<void> | undefined): Promise<void> {
  for (let attempt = 0; attempt < 20; attempt++) {
    try {
      await remove();
      return;
    } catch (error) {
      if (error instanceof DOMException && error.name === 'NotFoundError') return;
      await new Promise((resolve) => setTimeout(resolve, 100));
    }
  }
  console.error('No se ha podido borrar la exportación a medias');
}

/** Borra las que dejó una pestaña que se cerró a mitad. Las de otras pestañas abiertas se respetan. */
export async function removeStaleExports(): Promise<void> {
  try {
    const directory = await exportsDirectory(false);
    const { held = [] } = await navigator.locks.query();
    const inUse = new Set(held.map((lock) => lock.name));
    for await (const name of directory.keys()) {
      if (!inUse.has(lockName(name))) await directory.removeEntry(name).catch(() => undefined);
    }
  } catch {
    // No hay ninguna, o el navegador no ofrece este almacén.
  }
}

/** Solo existe dentro de un Worker, y por eso TypeScript no lo incluye entre los tipos de la página. */
interface SyncAccessHandle {
  write: (data: Uint8Array<ArrayBuffer>, options: { at: number }) => number;
  flush: () => void;
  close: () => void;
}

/** Abre el archivo para escribir. Solo dentro del Worker. */
export async function openTarget(
  target: Exclude<ExportTarget, { kind: 'memory' }>,
): Promise<WritableStream<StreamTargetChunk>> {
  // Escribe en una copia aparte y la da por buena al cerrar.
  if (target.kind === 'file') return target.handle.createWritable();
  const access = await (
    target.handle as FileSystemFileHandle & {
      createSyncAccessHandle: () => Promise<SyncAccessHandle>;
    }
  ).createSyncAccessHandle();
  return new WritableStream({
    write({ data, position }) {
      if (access.write(data, { at: position }) < data.byteLength) {
        throw new DOMException('Escritura incompleta', 'QuotaExceededError');
      }
    },
    close() {
      access.flush();
      access.close();
    },
    abort: () => access.close(),
  });
}
