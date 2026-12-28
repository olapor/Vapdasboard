import { z } from 'zod';
import type { ChannelManager } from './channel';

export const NETWORK_IDS = ['youtube', 'tiktok'] as const;
export const networkIdSchema = z.enum(NETWORK_IDS);
export type NetworkId = z.infer<typeof networkIdSchema>;

export const credentialsSchema = z.object({
  accessToken: z.string().min(1),
  refreshToken: z.string().min(1),
  /** Milisegundos desde 1970. */
  expiresAt: z.number(),
});
export type SocialCredentials = z.infer<typeof credentialsSchema>;

export interface RemoteAccount {
  id: string;
  name: string;
}

/** Quién puede verlo. Cada red ofrece las suyas y, en TikTok, dependen de cada cuenta. */
export const PRIVACIES = ['public', 'friends', 'followers', 'unlisted', 'private'] as const;
export const privacySchema = z.enum(PRIVACIES);
export type Privacy = z.infer<typeof privacySchema>;

export interface PublishOptions {
  privacies: Privacy[];
  /** La red publica sola a la hora que se le diga. */
  schedule?: boolean;
  /** Lo que el autor tiene permitido en su cuenta. Falta donde la red no lo pregunta. */
  interactions?: { comment: boolean; duet: boolean; stitch: boolean };
  maxSeconds?: number;
}

export const publicationSchema = z.strictObject({
  text: z.string().max(2000),
  privacy: privacySchema,
  allow: z.strictObject({ comment: z.boolean(), duet: z.boolean(), stitch: z.boolean() }),
  madeForKids: z.boolean(),
  publishAt: z.iso.datetime().exactOptional(),
  bytes: z.int().positive().max(4_294_967_296),
});
export type Publication = z.infer<typeof publicationSchema>;

export interface UploadSession {
  url: string;
  /** Con el que la red dice cómo va. Falta si basta con terminar de subirlo. */
  publicationId?: string;
}

export type PublicationStatus =
  { status: 'processing' } | { status: 'published'; url?: string } | { status: 'rejected' };

export interface ChunkRange {
  first: number;
  /** Incluido. */
  last: number;
  total: number;
}

/** Una red social. Todas las llamadas salen del servidor: las claves nunca llegan al navegador. */
export interface SocialNetwork {
  authorizeUrl: (request: { redirect: string; state: string; challenge: string }) => string;
  exchange: (grant: {
    code: string;
    redirect: string;
    verifier: string;
  }) => Promise<SocialCredentials>;
  refresh: (credentials: SocialCredentials) => Promise<SocialCredentials>;
  revoke: (credentials: SocialCredentials) => Promise<void>;
  account: (accessToken: string) => Promise<RemoteAccount>;
  options: (accessToken: string) => Promise<PublishOptions>;
  begin: (accessToken: string, publication: Publication) => Promise<UploadSession>;
  /** `url` del vídeo cuando la red la da al recibir el último trozo. */
  send: (
    session: string,
    chunk: Uint8Array<ArrayBuffer>,
    range: ChunkRange,
  ) => Promise<{ done: boolean; url?: string }>;
  status: (accessToken: string, publicationId: string) => Promise<PublicationStatus>;
  channel?: ChannelManager;
}

const MB = 1024 ** 2;
/** Múltiplo de 256 KiB, como pide YouTube, y por encima de los 5 MB que pide TikTok. */
export const CHUNK_BYTES = 8 * MB;
/** El último trozo se queda con el resto, así que puede medir casi el doble. */
export const MAX_CHUNK_BYTES = 2 * CHUNK_BYTES;

export const chunkCount = (bytes: number) => Math.max(1, Math.floor(bytes / CHUNK_BYTES));

export function chunkRange(index: number, total: number): ChunkRange {
  const first = index * CHUNK_BYTES;
  const last = index === chunkCount(total) - 1 ? total - 1 : first + CHUNK_BYTES - 1;
  return { first, last, total };
}

/** Código estable con el que la interfaz explica un rechazo de la red. */
export type SocialErrorCode =
  'social_reconnect' | 'social_limit' | 'social_not_reviewed' | 'social_rejected';
