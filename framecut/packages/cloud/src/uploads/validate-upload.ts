import { createHash } from 'node:crypto';
import { mkdtemp, open, rm } from 'node:fs/promises';
import { tmpdir } from 'node:os';
import { join } from 'node:path';
import type { CloudDatabase, ValidationTask } from '../database/cloud-database';
import type { MediaProbe } from '../media/ffprobe';
import { validateMedia } from '../media/validate';
import type { ValidationResult } from '../media/validate';
import type { ObjectStorage } from '../storage/object-storage';

const LEASE_SECONDS = 15 * 60;
/** Menos que la reserva: el archivo no puede estar analizándose dos veces. */
const DOWNLOAD_TIMEOUT_MS = 10 * 60 * 1000;
const HEAD_BYTES = 64;

export interface ValidationDependencies {
  database: Pick<CloudDatabase, 'claimValidation' | 'acceptAsset' | 'rejectAsset'>;
  storage: Pick<ObjectStorage, 'signDownload'>;
  probe: MediaProbe;
  fetch: typeof fetch;
  /** Carpeta para los temporales. Necesita sitio para el archivo más grande admitido. */
  directory?: string;
}

/**
 * Comprueba el siguiente archivo subido y lo acepta o lo rechaza. Devuelve `undefined` si no había
 * ninguno. Un fallo de red lanza un error y el archivo vuelve a la cola al caducar su reserva.
 */
export async function validateNextUpload(
  dependencies: ValidationDependencies,
): Promise<ValidationResult | undefined> {
  const { database, probe, directory = tmpdir() } = dependencies;
  const task = await database.claimValidation(LEASE_SECONDS);
  if (!task) return undefined;
  const folder = await mkdtemp(join(directory, 'framecut-analisis-'));
  try {
    const path = join(folder, 'original');
    const { sha256, ...file } = await download(task, path, dependencies);
    const result = await validateMedia(
      { ...file, path, expectedBytes: task.bytes, maxSeconds: task.maxMediaSeconds },
      probe,
    );
    if (result.ok) await database.acceptAsset(task, { ...result, sha256 });
    else await database.rejectAsset(task, result.reason);
    return result;
  } finally {
    await rm(folder, { recursive: true, force: true });
  }
}

/** Se detiene al pasar del tamaño esperado: el disco del servidor no depende de lo que diga R2. */
async function download(
  task: ValidationTask,
  path: string,
  { storage, fetch }: ValidationDependencies,
) {
  const url = storage.signDownload({ key: task.key, contentType: 'application/octet-stream' });
  const response = await fetch(url, {
    redirect: 'manual',
    signal: AbortSignal.timeout(DOWNLOAD_TIMEOUT_MS),
  });
  if (!response.ok || !response.body) {
    throw new Error(`No se pudo descargar el archivo que hay que analizar (${response.status})`);
  }
  const hash = createHash('sha256');
  const head = new Uint8Array(HEAD_BYTES);
  let bytes = 0;
  const file = await open(path, 'wx');
  try {
    for await (const chunk of response.body as AsyncIterable<Uint8Array>) {
      if (bytes < HEAD_BYTES) head.set(chunk.subarray(0, HEAD_BYTES - bytes), bytes);
      bytes += chunk.byteLength;
      if (bytes > task.bytes) break;
      hash.update(chunk);
      await file.writeFile(chunk);
    }
  } finally {
    await file.close();
  }
  return { bytes, head: head.subarray(0, bytes), sha256: hash.digest('hex') };
}
