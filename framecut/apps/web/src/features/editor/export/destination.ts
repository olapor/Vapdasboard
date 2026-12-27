import type { StreamTargetChunk } from '@framecut/engine';
import { createTemporaryFile, insist, removeStaleFiles } from '@/data/temporary-files';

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

/** Lo que cambia de un formato a otro al guardarlo. */
export const FILE_TYPES = {
  mp4: { extension: 'mp4', mime: 'video/mp4' },
  gif: { extension: 'gif', mime: 'image/gif' },
} as const;
export type ExportFormat = keyof typeof FILE_TYPES;

const DIRECTORY = 'exportaciones';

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
export async function openDestination(
  fileName: string,
  format: ExportFormat,
): Promise<Destination | undefined> {
  const { mime, extension } = FILE_TYPES[format];
  const { showSaveFilePicker } = window as SaveFilePicker;
  if (showSaveFilePicker) {
    try {
      const types = [{ accept: { [mime]: [`.${extension}`] } }];
      return await chosenFile(
        await showSaveFilePicker.call(window, { suggestedName: fileName, types }),
      );
    } catch (error) {
      if (error instanceof DOMException && error.name === 'AbortError') return undefined;
      console.error(error); // Una política lo impide: queda el archivo temporal.
    }
  }
  return openTemporary(fileName, format);
}

/** Destino que no pregunta nada: un archivo temporal o, si no se puede, la memoria. */
export async function openTemporary(fileName: string, format: ExportFormat): Promise<Destination> {
  const { mime } = FILE_TYPES[format];
  try {
    return await temporaryFile(fileName, format);
  } catch (error) {
    console.error(error); // Ventanas privadas de algunos navegadores.
    return {
      target: { kind: 'memory' },
      savedAs: null,
      file: (blob) => Promise.resolve(new File(blob ? [blob] : [], fileName, { type: mime })),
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

async function temporaryFile(fileName: string, format: ExportFormat): Promise<Destination> {
  const { mime, extension } = FILE_TYPES[format];
  const { handle, discard } = await createTemporaryFile(DIRECTORY, extension);
  return {
    target: { kind: 'temporary', handle },
    savedAs: null,
    file: async () => new File([await handle.getFile()], fileName, { type: mime }),
    discard,
  };
}

/** Borra las que dejó una pestaña que se cerró a mitad. Las de otras pestañas abiertas se respetan. */
export const removeStaleExports = () => removeStaleFiles(DIRECTORY);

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
