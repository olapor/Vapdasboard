import { z } from 'zod';
import { TICKET_HEADER } from '@/data/social-types';
import type {
  Privacy,
  PublicationStatus,
  PublishOptions,
  SocialAccount,
  UploadTicket,
} from '@/data/social-types';
import type { Schedule } from './schedule';

export class SocialError extends Error {
  constructor(readonly code: string) {
    super(code);
    this.name = 'SocialError';
  }
}

/** El servidor es esta misma aplicación, de la misma versión: su respuesta no se vuelve a validar. */
async function call<T>(path: string, init?: RequestInit): Promise<T> {
  let response: Response;
  try {
    response = await fetch(`/api/redes${path}`, { cache: 'no-store', ...init });
  } catch (error) {
    if (init?.signal?.aborted) throw error;
    throw new SocialError('offline');
  }
  const body: unknown = await response.json().catch(() => null);
  if (response.ok) return body as T;
  const known = z.object({ error: z.string() }).safeParse(body);
  throw new SocialError(known.success ? known.data.error : 'unavailable');
}
export { call as callSocial };

export const listAccounts = async () => (await call<{ accounts: SocialAccount[] }>('')).accounts;
export const disconnect = (id: string) => call(`/${id}`, { method: 'DELETE' });
export const readOptions = (id: string) => call<PublishOptions>(`/${id}/opciones`);

/** Cómo se publica en una cuenta. Lo elige la persona antes de empezar. */
export interface Channel {
  account: SocialAccount;
  privacy: Privacy;
  allow: { comment: boolean; duet: boolean; stitch: boolean };
  madeForKids: boolean;
  /** Falta si se publica en cuanto esté. */
  schedule?: Schedule;
}

const wait = (milliseconds: number, signal: AbortSignal) =>
  new Promise<void>((resolve, reject) => {
    const timer = setTimeout(resolve, milliseconds);
    signal.addEventListener(
      'abort',
      () => {
        clearTimeout(timer);
        reject(signal.reason as Error);
      },
      { once: true },
    );
  });

const ATTEMPTS = 3;
/** TikTok tarda en revisar lo subido. Pasado un rato, sigue él solo. */
const CHECKS = 20;
const CHECK_MS = 5000;

/** Sube un vídeo ya hecho y espera a que la red lo dé por bueno. */
export async function publish(
  { account, privacy, allow, madeForKids }: Channel,
  file: File,
  text: string,
  publishAt: Date | undefined,
  onProgress: (value: number) => void,
  signal: AbortSignal,
): Promise<PublicationStatus> {
  const { ticket, chunks, publicationId } = await call<UploadTicket>(
    `/${account.id}/publicaciones`,
    {
      method: 'POST',
      headers: { 'content-type': 'application/json' },
      body: JSON.stringify({
        ...{ text, privacy, allow, madeForKids, bytes: file.size },
        ...(publishAt && { publishAt: publishAt.toISOString() }),
      }),
      signal,
    },
  );
  let url: string | undefined;
  for (const { first, last } of chunks) {
    for (let attempt = 1; ; attempt++) {
      try {
        const sent = await call<{ done: boolean; url?: string }>(`/subida?desde=${first}`, {
          method: 'PUT',
          headers: { [TICKET_HEADER]: ticket, 'content-type': 'video/mp4' },
          body: file.slice(first, last + 1),
          signal,
        });
        url = sent.url ?? url;
        break;
      } catch (error) {
        // Solo merece la pena repetir lo que es de la conexión.
        const code = error instanceof SocialError ? error.code : '';
        if (attempt === ATTEMPTS || !['offline', 'unavailable'].includes(code)) throw error;
        await wait(1000 * attempt, signal);
      }
    }
    onProgress((last + 1) / file.size);
  }
  if (publicationId === undefined) return { status: 'published', ...(url && { url }) };
  const query = `/${account.id}/publicaciones?publicacion=${encodeURIComponent(publicationId)}`;
  for (let check = 0; check < CHECKS; check++) {
    const status = await call<PublicationStatus>(query, { signal });
    if (status.status !== 'processing') return status;
    await wait(CHECK_MS, signal);
  }
  return { status: 'processing' };
}
