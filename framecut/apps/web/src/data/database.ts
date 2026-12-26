import { openDB } from 'idb';
import type { DBSchema, IDBPDatabase } from 'idb';
import type { MediaRecord } from './media-store';
import type { ProjectSummary } from './project-repository';

export interface FramecutDB extends DBSchema {
  projects: { key: string; value: ProjectSummary };
  documents: { key: string; value: { id: string; revision: number; document: unknown } };
  media: { key: string; value: MediaRecord };
}

const DB_VERSION = 2;

export type Connect = () => Promise<IDBPDatabase<FramecutDB>>;

/** Conexión compartida por los almacenes. Se abre con la primera operación. */
export function createConnection(name = 'framecut'): Connect {
  let connection: Promise<IDBPDatabase<FramecutDB>> | undefined;
  const forget = () => {
    connection = undefined;
  };
  return () => {
    connection ??= openDB<FramecutDB>(name, DB_VERSION, {
      upgrade(db, oldVersion) {
        if (oldVersion < 1) {
          db.createObjectStore('projects', { keyPath: 'id' });
          db.createObjectStore('documents', { keyPath: 'id' });
        }
        if (oldVersion < 2) db.createObjectStore('media', { keyPath: 'id' });
      },
      // Otra pestaña con una versión más nueva necesita actualizar la base de datos.
      blocking(_current, _blocked, event) {
        (event.target as IDBDatabase).close();
        forget();
      },
      terminated: forget,
    }).catch((error: unknown) => {
      forget(); // Permite reintentar.
      throw error;
    });
    return connection;
  };
}
