import type { CloudDatabase, ValidationTask } from '../database/cloud-database';
import type { MediaProbe, MediaSource } from '../media/probe';
import { validateMedia } from '../media/validate';
import type { ValidationResult } from '../media/validate';
import type { ObjectStorage } from '../storage/object-storage';

const LEASE_SECONDS = 5 * 60;
const READ_TIMEOUT_MS = 30_000;

export interface ValidationDependencies {
  database: Pick<CloudDatabase, 'claimValidation' | 'acceptAsset' | 'rejectAsset'>;
  storage: Pick<ObjectStorage, 'signDownload'>;
  probe: MediaProbe;
  fetch: typeof fetch;
}

/**
 * Comprueba el siguiente archivo subido y lo acepta o lo rechaza. Devuelve `undefined` si no había
 * ninguno. Un fallo de red lanza un error y el archivo vuelve a la cola al caducar su reserva.
 *
 * Lee de R2 solo los tramos que necesita: no hay disco, ni memoria para un vídeo entero.
 */
export async function validateNextUpload(
  dependencies: ValidationDependencies,
): Promise<ValidationResult | undefined> {
  const { database, probe } = dependencies;
  const task = await database.claimValidation(LEASE_SECONDS);
  if (!task) return undefined;
  const result = await validateMedia(
    {
      ...remoteFile(task, dependencies),
      expectedBytes: task.bytes,
      maxSeconds: task.maxMediaSeconds,
    },
    probe,
  );
  if (result.ok) await database.acceptAsset(task, result);
  else await database.rejectAsset(task, result.reason);
  return result;
}

/** El tamaño ya se contrastó con R2 al cerrar la subida; cada lectura vuelve a comprobarlo. */
function remoteFile(task: ValidationTask, { storage, fetch }: ValidationDependencies): MediaSource {
  const url = storage.signDownload({ key: task.key, contentType: 'application/octet-stream' });
  return {
    bytes: task.bytes,
    async read(start, end) {
      const response = await fetch(url, {
        headers: { range: `bytes=${start}-${end - 1}` },
        redirect: 'manual',
        signal: AbortSignal.timeout(READ_TIMEOUT_MS),
      });
      const range = `bytes ${start}-${end - 1}/${task.bytes}`;
      if (response.status !== 206 || response.headers.get('content-range') !== range) {
        await response.body?.cancel();
        throw new Error(`No se pudo leer el archivo que hay que analizar (${response.status})`);
      }
      return new Uint8Array(await response.arrayBuffer());
    },
  };
}
