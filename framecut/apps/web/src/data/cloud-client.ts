import { parseProjectDocument } from '@framecut/core';
import type { ProjectDocument } from '@framecut/core';
import { z } from 'zod';
import { ACCOUNT_HEADER } from './cloud-types';
import type { CloudFile, CloudProject } from './cloud-types';
import { RevisionConflictError } from './project-repository';
import type { LoadResult, ProjectRepository } from './project-repository';

/** `code` es el que da el servidor, o `offline` si no se ha podido llegar a él. */
export class CloudRequestError extends Error {
  constructor(readonly code: string) {
    super(`La nube respondió: ${code}`);
    this.name = 'CloudRequestError';
  }
}

const PART_CONCURRENCY = 3;
const PART_ATTEMPTS = 4;

type Send = (method: string, path: string, body?: unknown) => Promise<unknown>;

const createSender =
  (accountId: string, fetcher: typeof fetch): Send =>
  async (method, path, body) => {
    const response = await fetcher(`/api/nube/${path}`, {
      method,
      cache: 'no-store',
      // Si en otra pestaña ha entrado otra persona, la petición se rechaza en vez de ir a su cuenta.
      headers: {
        [ACCOUNT_HEADER]: accountId,
        ...(body !== undefined && { 'content-type': 'application/json' }),
      },
      ...(body !== undefined && { body: JSON.stringify(body) }),
    }).catch(() => {
      throw new CloudRequestError('offline');
    });
    const reply: unknown = await response.json().catch(() => undefined);
    if (response.ok) return reply;
    const code = (reply as { error?: unknown } | undefined)?.error;
    throw new CloudRequestError(typeof code === 'string' ? code : 'unavailable');
  };

const summarySchema: z.ZodType<CloudProject> = z.object({
  id: z.string(),
  name: z.string(),
  width: z.number(),
  height: z.number(),
  frameRate: z.object({ num: z.number(), den: z.number() }),
  background: z.string(),
  createdAt: z.string(),
  updatedAt: z.string(),
  revision: z.int(),
});
const revisionSchema = z.object({ revision: z.int() });
const planSchema = z.union([
  z.object({ status: z.literal('uploading'), partBytes: z.int(), parts: z.int() }),
  z.object({ status: z.enum(['processing', 'ready']) }),
]);

export interface CloudRepository extends ProjectRepository {
  list(): Promise<CloudProject[]>;
  files(projectId: string): Promise<CloudFile[]>;
  upload(request: {
    projectId: string;
    assetId: string;
    name: string;
    file: Blob;
    onProgress: (bytes: number) => void;
    signal: AbortSignal;
  }): Promise<void>;
  download(assetId: string, signal: AbortSignal): Promise<Blob>;
}

/** `ProjectRepository` sobre la API propia. Los archivos viajan directamente entre el navegador y R2. */
export function createCloudRepository(
  accountId: string,
  fetcher: typeof fetch = (...args) => fetch(...args),
): CloudRepository {
  const send = createSender(accountId, fetcher);

  async function sendPart(assetId: string, partNumber: number, content: Blob, signal: AbortSignal) {
    for (let attempt = 1; ; attempt += 1) {
      signal.throwIfAborted();
      try {
        // Se firma justo antes de usarla, también al repetir: caduca a los quince minutos.
        const reply = await send('POST', `subidas/${assetId}/partes`, { parts: [partNumber] });
        const url = z.object({ parts: z.tuple([z.object({ url: z.string() })]) }).parse(reply)
          .parts[0].url;
        const response = await fetcher(url, { method: 'PUT', body: content, signal });
        const etag = response.headers.get('etag');
        if (response.ok && etag) return { partNumber, etag };
        throw new CloudRequestError('upload_failed');
      } catch (error) {
        signal.throwIfAborted();
        const permanent = error instanceof CloudRequestError && !isTransient(error);
        if (permanent || attempt >= PART_ATTEMPTS) throw toRequestError(error);
        await new Promise((resolve) => setTimeout(resolve, 500 * 2 ** attempt));
      }
    }
  }

  return {
    async list() {
      return z.object({ projects: z.array(summarySchema) }).parse(await send('GET', 'proyectos'))
        .projects;
    },

    async create(document) {
      await send('POST', 'proyectos', { document });
    },

    async load(id): Promise<LoadResult> {
      let reply: unknown;
      try {
        reply = await send('GET', `proyectos/${id}`);
      } catch (error) {
        if (error instanceof CloudRequestError && error.code === 'project_not_found') {
          return { status: 'not-found' };
        }
        throw error;
      }
      const { document, revision } = z
        .object({ document: z.unknown(), revision: z.int() })
        .parse(reply);
      const parsed = parseProjectDocument(document);
      if (!parsed.ok) return { status: 'unreadable', reason: parsed.reason };
      return { status: 'ok', document: parsed.document, revision };
    },

    async save(document: ProjectDocument, expectedRevision) {
      try {
        const reply = await send('PUT', `proyectos/${document.id}`, {
          document,
          revision: expectedRevision,
        });
        return revisionSchema.parse(reply).revision;
      } catch (error) {
        if (error instanceof CloudRequestError && error.code === 'revision_conflict') {
          throw new RevisionConflictError(document.id);
        }
        throw error;
      }
    },

    async remove(id) {
      await send('DELETE', `proyectos/${id}`);
    },

    async files(projectId) {
      const status = z.enum(['reserved', 'uploading', 'processing', 'ready', 'rejected']);
      const reply = await send('GET', `proyectos/${projectId}/archivos`);
      return z.object({ files: z.array(z.object({ id: z.string(), status })) }).parse(reply).files;
    },

    async upload({ projectId, assetId, name, file, onProgress, signal }) {
      const plan = planSchema.parse(
        await send('POST', 'subidas', { projectId, assetId, name, bytes: file.size }),
      );
      if (plan.status !== 'uploading') return;
      const { partBytes, parts: count } = plan;
      const done: { partNumber: number; etag: string }[] = [];
      let next = 1;
      let sent = 0;
      const worker = async () => {
        while (next <= count) {
          const partNumber = next;
          next += 1;
          const start = (partNumber - 1) * partBytes;
          const content = file.slice(start, start + partBytes);
          done.push(await sendPart(assetId, partNumber, content, signal));
          sent += content.size;
          onProgress(sent);
        }
      };
      await Promise.all(Array.from({ length: Math.min(PART_CONCURRENCY, count) }, worker));
      await send('POST', `subidas/${assetId}/completar`, { parts: done });
    },

    async download(assetId, signal) {
      const { url } = z.object({ url: z.string() }).parse(await send('GET', `archivos/${assetId}`));
      try {
        const response = await fetcher(url, { signal });
        if (!response.ok) throw new CloudRequestError('download_failed');
        return await response.blob();
      } catch (error) {
        signal.throwIfAborted();
        throw toRequestError(error);
      }
    },
  };
}

const isTransient = ({ code }: CloudRequestError) =>
  ['offline', 'unavailable', 'upload_failed'].includes(code);

/** Un fallo de red al hablar con R2 llega como `TypeError`, sin más detalle. */
const toRequestError = (error: unknown) =>
  error instanceof TypeError ? new CloudRequestError('offline') : (error as Error);
