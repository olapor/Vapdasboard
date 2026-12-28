import 'server-only';
import {
  chunkCount,
  chunkRange,
  CloudError,
  createNetwork,
  createSealer,
  credentialsSchema,
  networkIdSchema,
} from '@framecut/cloud';
import type {
  ChunkRange,
  NetworkId,
  Publication,
  SocialCredentials,
  SocialNetwork,
  VideoChanges,
} from '@framecut/cloud';
import { cache } from 'react';
import { z } from 'zod';
import type { SocialAccount, UploadTicket } from '@/data/social-types';
import { cloudConfig, requireAccounts } from './cloud';
import { createAdminClient } from './supabase';

/** Se renueva un poco antes de que caduque: la petición tarda en llegar. */
const MARGIN_MS = 5 * 60 * 1000;
/** Lo que TikTok deja abierta una subida. */
const TICKET_MS = 60 * 60 * 1000;
const HANDSHAKE_MS = 10 * 60 * 1000;

function socialConfig() {
  const { social } = cloudConfig();
  if (!social) throw new CloudError('not_found', 404);
  return social;
}

function networkFor(id: NetworkId): SocialNetwork {
  const network = createNetwork(id, socialConfig());
  if (!network) throw new CloudError('not_found', 404);
  return network;
}

const sealer = cache(() => createSealer(socialConfig().secret));
const table = () => createAdminClient().from('social_connections');
const redirectFor = (id: NetworkId) => `${requireAccounts().siteUrl}/api/redes/volver/${id}`;

/** Los permisos guardados de una persona no se pueden abrir como si fueran de otra. */
const credentialsOf = (ownerId: string) => `permisos:${ownerId}`;
const uploadsOf = (ownerId: string) => `subida:${ownerId}`;

const rowSchema = z.object({ id: z.string(), network: networkIdSchema, name: z.string() });

/** `error.message` puede citar datos de la fila: al registro solo va el código. */
function check(error: { code: string } | null): void {
  if (error) throw new Error(`No se pudieron leer las cuentas conectadas (${error.code})`);
}

export async function listConnections(ownerId: string): Promise<SocialAccount[]> {
  const { data, error } = await table()
    .select('id, network, name')
    .eq('owner_id', ownerId)
    .order('created_at');
  check(error);
  const { social } = cloudConfig();
  return z
    .array(rowSchema)
    .parse(data)
    .filter(({ network }) => social?.[network] !== undefined);
}

const handshakeSchema = z.object({
  ownerId: z.string(),
  network: networkIdSchema,
  state: z.string(),
  verifier: z.string(),
  until: z.number(),
  /** Pantalla desde la que se conecta. */
  from: z.enum(['automatizar', 'canal']),
});
export type HandshakeOrigin = z.infer<typeof handshakeSchema>['from'];

const random = () => Buffer.from(crypto.getRandomValues(new Uint8Array(32))).toString('base64url');

/** Dirección de la red y lo que hay que recordar hasta la vuelta, cifrado para una cookie. */
export async function startConnection(ownerId: string, network: NetworkId, from: HandshakeOrigin) {
  const [state, verifier] = [random(), random()];
  const digest = await crypto.subtle.digest('SHA-256', new TextEncoder().encode(verifier));
  const url = networkFor(network).authorizeUrl({
    redirect: redirectFor(network),
    state,
    challenge: Buffer.from(digest).toString('base64url'),
  });
  const until = Date.now() + HANDSHAKE_MS;
  const cookie = await sealer().seal(
    { ownerId, network, state, verifier, until, from },
    'conectar',
  );
  return { url, cookie };
}

/**
 * Termina la conexión. El `state` tiene que ser el de este navegador y la persona, la que empezó: si no,
 * alguien podría colar su cuenta en la de otro, y los vídeos acabarían donde no deben.
 */
export async function finishConnection(
  ownerId: string,
  network: NetworkId,
  { cookie, state, code }: { cookie: string; state: string; code: string },
): Promise<HandshakeOrigin> {
  const started = await sealer().open(cookie, 'conectar', handshakeSchema);
  if (
    started?.ownerId !== ownerId ||
    started.network !== network ||
    started.state !== state ||
    started.until < Date.now()
  ) {
    throw new CloudError('forbidden', 403);
  }
  const remote = networkFor(network);
  const { verifier } = started;
  const credentials = await remote.exchange({ code, verifier, redirect: redirectFor(network) });
  const account = await remote.account(credentials.accessToken);
  const { error } = await table().upsert(
    {
      ...{ owner_id: ownerId, network, remote_id: account.id, name: account.name.slice(0, 200) },
      sealed: await sealer().seal(credentials, credentialsOf(ownerId)),
      updated_at: new Date().toISOString(),
    },
    { onConflict: 'owner_id,network,remote_id' },
  );
  check(error);
  return started.from;
}

async function openConnection(ownerId: string, id: string) {
  const { data, error } = await table()
    .select('network, sealed')
    .eq('owner_id', ownerId)
    .eq('id', id)
    .maybeSingle();
  check(error);
  if (!data) throw new CloudError('not_found', 404);
  const { network, sealed } = z
    .object({ network: networkIdSchema, sealed: z.string() })
    .parse(data);
  const credentials = await sealer().open(sealed, credentialsOf(ownerId), credentialsSchema);
  return { id: network, network: networkFor(network), credentials };
}

/** La red y un permiso que todavía vale. */
async function authorize(ownerId: string, connectionId: string) {
  const { id, network, credentials } = await openConnection(ownerId, connectionId);
  // Si se cambia la clave del servidor, hay que volver a conectar.
  if (!credentials) throw new CloudError('social_reconnect', 409);
  if (credentials.expiresAt > Date.now() + MARGIN_MS) {
    return { id, network, accessToken: credentials.accessToken };
  }
  const renewed: SocialCredentials = await network.refresh(credentials);
  const { error } = await table()
    .update({
      sealed: await sealer().seal(renewed, credentialsOf(ownerId)),
      updated_at: new Date().toISOString(),
    })
    .eq('owner_id', ownerId)
    .eq('id', connectionId);
  // TikTok da otro permiso de renovación cada vez: si no se guarda, el siguiente intento fallará.
  check(error);
  return { id, network, accessToken: renewed.accessToken };
}

export async function removeConnection(ownerId: string, connectionId: string): Promise<void> {
  const { network, credentials } = await openConnection(ownerId, connectionId);
  // Aunque la red no conteste, aquí se olvida: es lo que se ha pedido.
  if (credentials) {
    await network.revoke(credentials).catch(() => console.error('No se pudo retirar un permiso'));
  }
  const { error } = await table().delete().eq('owner_id', ownerId).eq('id', connectionId);
  check(error);
}

export async function publishOptions(ownerId: string, connectionId: string) {
  const { network, accessToken } = await authorize(ownerId, connectionId);
  return network.options(accessToken);
}

const ticketSchema = z.object({
  network: networkIdSchema,
  url: z.string(),
  total: z.number(),
  until: z.number(),
});

export async function beginPublication(
  ownerId: string,
  connectionId: string,
  publication: Publication,
): Promise<UploadTicket> {
  const { id, network, accessToken } = await authorize(ownerId, connectionId);
  const { url, publicationId } = await network.begin(accessToken, publication);
  const total = publication.bytes;
  const until = Date.now() + TICKET_MS;
  return {
    ticket: await sealer().seal({ network: id, url, total, until }, uploadsOf(ownerId)),
    chunks: Array.from({ length: chunkCount(total) }, (_, index) => {
      const { first, last } = chunkRange(index, total);
      return { first, last };
    }),
    ...(publicationId !== undefined && { publicationId }),
  };
}

/** Pasa un trozo a la red. El vídeo no se guarda en ningún momento. */
export async function sendChunk(
  ownerId: string,
  ticket: string,
  first: number,
  chunk: Uint8Array<ArrayBuffer>,
) {
  const open = await sealer().open(ticket, uploadsOf(ownerId), ticketSchema);
  if (!open || open.until < Date.now()) throw new CloudError('forbidden', 403);
  const range: ChunkRange = { first, last: first + chunk.byteLength - 1, total: open.total };
  if (chunk.byteLength === 0 || range.last >= open.total) {
    throw new CloudError('invalid_request', 422);
  }
  return networkFor(open.network).send(open.url, chunk, range);
}

export async function publicationStatus(
  ownerId: string,
  connectionId: string,
  publicationId: string,
) {
  const { network, accessToken } = await authorize(ownerId, connectionId);
  return network.status(accessToken, publicationId);
}

/** El canal de una cuenta, si su red deja llevarlo desde fuera. */
async function openChannel(ownerId: string, connectionId: string) {
  const { network, accessToken } = await authorize(ownerId, connectionId);
  if (!network.channel) throw new CloudError('not_found', 404);
  return { channel: network.channel, accessToken };
}

export async function channelOverview(ownerId: string, connectionId: string) {
  const { channel, accessToken } = await openChannel(ownerId, connectionId);
  return channel.overview(accessToken);
}

export async function updateVideo(
  ownerId: string,
  connectionId: string,
  videoId: string,
  changes: VideoChanges,
): Promise<void> {
  const { channel, accessToken } = await openChannel(ownerId, connectionId);
  await channel.update(accessToken, videoId, changes);
}

export async function videoComments(ownerId: string, connectionId: string, videoId: string) {
  const { channel, accessToken } = await openChannel(ownerId, connectionId);
  return channel.comments(accessToken, videoId);
}

export async function replyToComment(
  ownerId: string,
  connectionId: string,
  commentId: string,
  text: string,
): Promise<void> {
  const { channel, accessToken } = await openChannel(ownerId, connectionId);
  await channel.reply(accessToken, commentId, text);
}
