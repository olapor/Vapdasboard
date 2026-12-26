import type { CloudDatabase } from '../database/cloud-database';
import type { ObjectStorage } from '../storage/object-storage';

const BATCH = 100;

export interface MaintenanceDependencies {
  database: Pick<CloudDatabase, 'expireUploads' | 'claimDeletions' | 'finishDeletion'>;
  storage: Pick<ObjectStorage, 'abortUpload' | 'remove'>;
  /** Cuántos objetos borrar de una vez. */
  batch?: number;
}

export interface MaintenanceReport {
  expiredUploads: number;
  deletedObjects: number;
  /** Vuelven a la cola solos. Si se repiten, revisar las credenciales de R2. */
  failures: unknown[];
}

/** Libera lo abandonado y borra de R2 lo que ya no es de nadie. Pensado para cada pocos minutos. */
export async function runMaintenance({
  database,
  storage,
  batch = BATCH,
}: MaintenanceDependencies): Promise<MaintenanceReport> {
  const expiredUploads = await database.expireUploads();
  const failures: unknown[] = [];
  let deletedObjects = 0;
  for (const { key, uploadId } of await database.claimDeletions(batch)) {
    try {
      // En este orden: una subida cancelada ya no se puede completar después del borrado.
      if (uploadId !== null) await storage.abortUpload(key, uploadId);
      await storage.remove(key);
      await database.finishDeletion(key);
      deletedObjects += 1;
    } catch (error) {
      failures.push(error);
    }
  }
  return { expiredUploads, deletedObjects, failures };
}
