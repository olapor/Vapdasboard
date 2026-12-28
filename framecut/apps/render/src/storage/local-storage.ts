import { randomUUID } from 'node:crypto';
import { constants } from 'node:fs';
import { copyFile, lstat, mkdir, open, readdir, rename, rm } from 'node:fs/promises';
import { basename, dirname, join, resolve, sep } from 'node:path';
import type { LocalFile, MediaSource, MediaStorage } from './storage';

/**
 * Archivos en disco: `originales/<dueño>/<recurso>` y `salidas/<clave>`. Para desarrollo y para un
 * servidor propio.
 */
export function createLocalStorage(root: string): MediaStorage {
  const outputs = resolve(root, 'salidas');
  return {
    sources: (ownerId) => folderSource(inside(resolve(root, 'originales'), ownerId)),
    publish: async (path, key) => moveAtomically(path, inside(outputs, key)),
    remove: async (key) => rm(inside(outputs, key), { force: true }),
  };
}

/** Originales sueltos en una carpeta. El nombre es la clave del recurso, con o sin extensión. */
export function folderSource(folder: string): MediaSource {
  return {
    async fetch(assetId) {
      const exact = await regularFile(inside(folder, assetId));
      if (exact) return exact;
      const names = await readdir(folder).catch(() => []);
      const name = names.find((entry) => entry.replace(/\.[^.]+$/, '') === assetId);
      return name === undefined ? undefined : regularFile(inside(folder, name));
    },
  };
}

/** Las claves llegan ya validadas; esto es una segunda barrera por si alguna no lo está. */
function inside(folder: string, name: string): string {
  const path = resolve(folder, name);
  if (!path.startsWith(folder + sep)) throw new Error('Ruta fuera de su carpeta');
  return path;
}

async function regularFile(path: string): Promise<LocalFile | undefined> {
  // `lstat` y no `stat`: un enlace podría llevar a cualquier archivo del servidor.
  const info = await lstat(path).catch((error: NodeJS.ErrnoException) => {
    if (error.code === 'ENOENT' || error.code === 'ENOTDIR') return undefined;
    throw error;
  });
  return info?.isFile() ? { path, bytes: info.size } : undefined;
}

/** Con el nombre definitivo solo aparece el archivo entero, también entre discos distintos. */
export async function moveAtomically(from: string, to: string): Promise<void> {
  const folder = dirname(to);
  await mkdir(folder, { recursive: true });
  const partial = join(folder, `.${basename(to)}.${randomUUID()}`);
  try {
    await rename(from, partial).catch(async (error: NodeJS.ErrnoException) => {
      if (error.code !== 'EXDEV') throw error;
      await copyFile(from, partial, constants.COPYFILE_EXCL);
      await rm(from, { force: true });
    });
    await syncToDisk(partial);
    await rename(partial, to);
  } finally {
    await rm(partial, { force: true });
  }
}

/** Sin esto, un corte de corriente podría dejar el nombre puesto y el contenido sin escribir. */
async function syncToDisk(path: string): Promise<void> {
  const file = await open(path, 'r+');
  try {
    await file.sync();
  } finally {
    await file.close();
  }
}
