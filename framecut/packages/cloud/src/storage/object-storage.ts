import type { StorageConfig } from '../config';
import { completeUploadBody } from './multipart';
import type { UploadedPart } from './multipart';
import { presignUrl, signHeaders } from './sigv4';
import type { SigningContext } from './sigv4';

/** Basta con empezar la petición antes de que caduque; no hace falta terminarla. */
const UPLOAD_SECONDS = 15 * 60;
const DOWNLOAD_SECONDS = 10 * 60;
const REQUEST_TIMEOUT_MS = 30_000;

export interface SignedDownload {
  key: string;
  contentType: string;
  /** Con nombre, el navegador lo guarda como archivo; sin él, lo puede reproducir. */
  fileName?: string;
}

export interface ObjectStorage {
  createUpload(key: string): Promise<string>;
  signPart(part: { key: string; uploadId: string; partNumber: number; bytes: number }): string;
  /** `false` si esa subida ya no existe: se completó antes, se canceló o caducó. */
  completeUpload(key: string, uploadId: string, parts: readonly UploadedPart[]): Promise<boolean>;
  abortUpload(key: string, uploadId: string): Promise<void>;
  /** Subida de una pieza, para lo que generan los procesos de FRAMECUT. */
  signUpload(object: { key: string; bytes: number; contentType: string }): string;
  signDownload(download: SignedDownload): string;
  /** Tamaño real del objeto, o `undefined` si no existe. */
  size(key: string): Promise<number | undefined>;
  remove(key: string): Promise<void>;
}

export class StorageError extends Error {
  constructor(
    readonly operation: string,
    readonly status: number,
    readonly code: string | undefined,
  ) {
    // Sin la URL: va firmada y este texto acaba en los registros.
    super(`R2 rechazó «${operation}» (${status}${code ? `, ${code}` : ''})`);
    this.name = 'StorageError';
  }
}

export interface ObjectStorageDependencies {
  config: StorageConfig;
  fetch: typeof fetch;
  now: () => Date;
}

export function createObjectStorage({
  config,
  fetch,
  now,
}: ObjectStorageDependencies): ObjectStorage {
  const context = (): SigningContext => ({
    accessKeyId: config.accessKeyId,
    secretAccessKey: config.secretAccessKey,
    region: 'auto',
    service: 's3',
    now: now(),
  });

  const locate = (key: string, query: Readonly<Record<string, string>> = {}) => {
    const url = new URL(`${config.endpoint}/${config.bucket}/${key}`);
    for (const [name, value] of Object.entries(query)) url.searchParams.set(name, value);
    return url;
  };

  async function send(
    operation: string,
    request: { method: string; url: URL; headers?: Record<string, string>; body?: string },
    { mayBeMissing = false } = {},
  ) {
    const response = await fetch(request.url, {
      method: request.method,
      headers: signHeaders(request, context()),
      redirect: 'manual',
      signal: AbortSignal.timeout(REQUEST_TIMEOUT_MS),
      ...(request.body === undefined ? {} : { body: request.body }),
    });
    const text = await response.text();
    const code = text.includes('<Error>') ? readTag(text, 'Code') : undefined;
    // Completar una subida puede responder 200 y llevar el error dentro.
    const failed = !response.ok || code !== undefined;
    // Un bucket mal configurado también da 404, y no significa que el objeto se haya borrado.
    const missing = mayBeMissing && response.status === 404 && code !== 'NoSuchBucket';
    if (failed && !missing) throw new StorageError(operation, response.status, code);
    return { response, text };
  }

  return {
    async createUpload(key) {
      const { response, text } = await send('crear subida', {
        method: 'POST',
        url: locate(key, { uploads: '' }),
        // El tipo que declare el usuario no es fiable. El comprobado se aplica al descargar.
        headers: { 'content-type': 'application/octet-stream' },
      });
      const uploadId = readTag(text, 'UploadId');
      if (!uploadId) throw new StorageError('crear subida', response.status, 'SinUploadId');
      return uploadId;
    },

    signPart({ key, uploadId, partNumber, bytes }) {
      return presignUrl(
        {
          method: 'PUT',
          url: locate(key, { partNumber: String(partNumber), uploadId }),
          headers: { 'content-length': String(bytes) },
          expiresSeconds: UPLOAD_SECONDS,
        },
        context(),
      );
    },

    async completeUpload(key, uploadId, parts) {
      const { response } = await send(
        'completar subida',
        { method: 'POST', url: locate(key, { uploadId }), body: completeUploadBody(parts) },
        { mayBeMissing: true },
      );
      return response.status !== 404;
    },

    async abortUpload(key, uploadId) {
      await send(
        'cancelar subida',
        { method: 'DELETE', url: locate(key, { uploadId }) },
        { mayBeMissing: true },
      );
    },

    signUpload({ key, bytes, contentType }) {
      return presignUrl(
        {
          method: 'PUT',
          url: locate(key),
          headers: { 'content-length': String(bytes), 'content-type': contentType },
          expiresSeconds: UPLOAD_SECONDS,
        },
        context(),
      );
    },

    signDownload({ key, contentType, fileName }) {
      return presignUrl(
        {
          method: 'GET',
          url: locate(key, {
            'response-content-type': contentType,
            'response-content-disposition':
              fileName === undefined
                ? 'inline'
                : `attachment; filename*=UTF-8''${encodeURIComponent(fileName).replace(/['()*]/g, '_')}`,
          }),
          expiresSeconds: DOWNLOAD_SECONDS,
        },
        context(),
      );
    },

    async size(key) {
      const { response } = await send(
        'medir objeto',
        { method: 'HEAD', url: locate(key) },
        { mayBeMissing: true },
      );
      if (response.status === 404) return undefined;
      const length = Number(response.headers.get('content-length') ?? Number.NaN);
      if (!Number.isSafeInteger(length)) {
        throw new StorageError('medir objeto', response.status, 'SinTamaño');
      }
      return length;
    },

    async remove(key) {
      await send('borrar objeto', { method: 'DELETE', url: locate(key) }, { mayBeMissing: true });
    },
  };
}

/** Las respuestas de S3 son XML plano: para dos campos no compensa un analizador. */
function readTag(xml: string, tag: string): string | undefined {
  return new RegExp(`<${tag}>([^<]*)</${tag}>`).exec(xml)?.[1];
}
