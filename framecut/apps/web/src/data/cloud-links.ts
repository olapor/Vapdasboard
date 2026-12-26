import { openDB } from 'idb';
import type { DBSchema, IDBPDatabase } from 'idb';

/**
 * Qué versión de un proyecto era igual aquí y en la nube la última vez. Comparándola con las de ahora se
 * sabe quién ha cambiado. Va por cuenta: en un ordenador compartido, la de otro no cuenta.
 */
export interface CloudLink {
  accountId: string;
  projectId: string;
  localRevision: number;
  cloudRevision: number;
  cloudCreatedAt: string;
  /** Todos sus archivos están comprobados en la nube y también aquí. */
  complete: boolean;
}

export interface CloudLinks {
  get(accountId: string, projectId: string): Promise<CloudLink | undefined>;
  put(link: CloudLink): Promise<void>;
  remove(accountId: string, projectId: string): Promise<void>;
}

interface LinksDB extends DBSchema {
  links: { key: [string, string]; value: CloudLink };
}

/** En su propia base de datos: quien no usa la nube ni la crea. */
export function createCloudLinks(name = 'framecut-nube'): CloudLinks {
  let connection: Promise<IDBPDatabase<LinksDB>> | undefined;
  const connect = () => {
    connection ??= openDB<LinksDB>(name, 1, {
      upgrade: (db) => void db.createObjectStore('links', { keyPath: ['accountId', 'projectId'] }),
      terminated: () => (connection = undefined),
    }).catch((error: unknown) => {
      connection = undefined;
      throw error;
    });
    return connection;
  };
  return {
    get: async (...key) => (await connect()).get('links', key),
    put: async (link) => void (await (await connect()).put('links', link)),
    remove: async (...key) => (await connect()).delete('links', key),
  };
}
