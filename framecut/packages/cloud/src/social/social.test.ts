import { expect, test } from 'vitest';
import { z } from 'zod';
import type { SocialConfig } from '../config';
import { CHUNK_BYTES, chunkCount, chunkRange, MAX_CHUNK_BYTES } from './network';
import type { Publication } from './network';
import { createNetwork } from './networks';
import { createSealer } from './seal';
import { splitText } from './youtube';

const secret = Buffer.alloc(32, 7).toString('base64');
const app = { clientId: 'app', clientSecret: 'secreto' };
const config: SocialConfig = { secret, youtube: app, tiktok: app };
const publication: Publication = {
  ...{ text: 'Título <b>\n#shorts', privacy: 'public', madeForKids: false, bytes: 20_000_000 },
  allow: { comment: true, duet: false, stitch: false },
};

/** Contesta lo indicado y apunta lo que se ha pedido. */
function answering(body: unknown, init: ResponseInit = {}) {
  const asked: { url: string; init: RequestInit | undefined }[] = [];
  const fetcher = ((url: URL | string, options?: RequestInit) => {
    asked.push({ url: String(url), init: options });
    return Promise.resolve(new Response(body === null ? null : JSON.stringify(body), init));
  }) as typeof fetch;
  return { asked, fetcher };
}

test('lo cifrado solo se abre con la misma clave y para lo mismo', async () => {
  const sealer = createSealer(secret);
  const sealed = await sealer.seal({ token: 'abc' }, 'persona-1');
  const schema = z.object({ token: z.string() });
  expect(sealed).not.toContain('abc');
  expect(await sealer.open(sealed, 'persona-1', schema)).toEqual({ token: 'abc' });
  expect(await sealer.open(sealed, 'persona-2', schema)).toBeUndefined();
  // Siempre distinto del original: un final fijo coincidiría con él de vez en cuando.
  const forged = Buffer.from(sealed, 'base64url');
  forged.writeUInt8(forged.readUInt8(forged.length - 1) ^ 1, forged.length - 1);
  expect(await sealer.open(forged.toString('base64url'), 'persona-1', schema)).toBeUndefined();
  const other = createSealer(Buffer.alloc(32, 8).toString('base64'));
  expect(await other.open(sealed, 'persona-1', schema)).toBeUndefined();
});

test('los trozos cubren el archivo sin huecos y ninguno pasa del máximo', () => {
  for (const total of [1, CHUNK_BYTES - 1, CHUNK_BYTES, 2 * CHUNK_BYTES + 5, 100_000_123]) {
    let next = 0;
    for (let index = 0; index < chunkCount(total); index++) {
      const { first, last } = chunkRange(index, total);
      expect(first).toBe(next);
      expect(last - first + 1).toBeLessThanOrEqual(MAX_CHUNK_BYTES);
      next = last + 1;
    }
    expect(next).toBe(total);
  }
});

test('YouTube: título de la primera línea, y la subida solo va a Google', async () => {
  expect(splitText('')).toEqual({ title: 'Vídeo', description: '' });
  expect(splitText('a'.repeat(300)).title).toHaveLength(100);
  const { asked, fetcher } = answering(null, {
    headers: { location: 'https://www.googleapis.com/upload/sesion' },
  });
  const youtube = createNetwork('youtube', config, fetcher);
  const session = await youtube?.begin('permiso', publication);
  expect(session?.url).toBe('https://www.googleapis.com/upload/sesion');
  expect(JSON.parse(String(asked[0]?.init?.body))).toMatchObject({
    snippet: { title: 'Título b' },
    status: { privacyStatus: 'public', selfDeclaredMadeForKids: false },
  });
  const range = chunkRange(0, 5);
  await expect(youtube?.send('https://otro.example/x', new Uint8Array(5), range)).rejects.toThrow(
    'social_rejected',
  );
  expect(asked).toHaveLength(1);
});

test('TikTok: pide lo que elige el autor y explica sus rechazos', async () => {
  const ok = answering({
    data: { publish_id: 'p1', upload_url: 'https://open-upload.tiktokapis.com/video/?id=1' },
    error: { code: 'ok' },
  });
  const session = await createNetwork('tiktok', config, ok.fetcher)?.begin('permiso', publication);
  expect(session).toMatchObject({ publicationId: 'p1' });
  expect(JSON.parse(String(ok.asked[0]?.init?.body))).toMatchObject({
    post_info: {
      privacy_level: 'PUBLIC_TO_EVERYONE',
      ...{ disable_comment: false, disable_duet: true, disable_stitch: true },
    },
    source_info: { chunk_size: CHUNK_BYTES, total_chunk_count: 2 },
  });
  for (const [code, meaning] of [
    ['unaudited_client_can_only_post_to_private_accounts', 'social_not_reviewed'],
    ['spam_risk_too_many_posts', 'social_limit'],
    ['access_token_invalid', 'social_reconnect'],
  ]) {
    const { fetcher } = answering({ data: {}, error: { code } }, { status: 403 });
    const tiktok = createNetwork('tiktok', config, fetcher);
    await expect(tiktok?.begin('permiso', publication)).rejects.toThrow(meaning);
  }
});

test('un permiso retirado pide volver a conectar, y una avería no', async () => {
  const old = { accessToken: 'a', refreshToken: 'r', expiresAt: 0 };
  for (const id of ['youtube', 'tiktok'] as const) {
    const refused = answering({ error: 'invalid_grant' }, { status: 400 });
    await expect(createNetwork(id, config, refused.fetcher)?.refresh(old)).rejects.toThrow(
      'social_reconnect',
    );
    const down = answering({}, { status: 503 });
    await expect(createNetwork(id, config, down.fetcher)?.refresh(old)).rejects.toThrow(
      'no responde',
    );
  }
});

test('cambiar un vídeo conserva sus etiquetas y solo sigue programado si sigue privado', async () => {
  const publishAt = '2027-01-01T18:00:00Z';
  const { asked, fetcher } = answering({
    items: [
      {
        id: 'video1',
        snippet: { categoryId: '22', tags: ['uno'], title: 'Viejo' },
        status: { privacyStatus: 'private', publishAt, embeddable: false },
      },
    ],
  });
  const channel = createNetwork('youtube', config, fetcher)?.channel;
  const changes = { title: 'Nuevo', description: '', privacy: 'private' } as const;
  await channel?.update('permiso', 'video1', changes);
  await channel?.update('permiso', 'video1', { ...changes, privacy: 'public' });
  const sent = [1, 3].map((index) => JSON.parse(String(asked[index]?.init?.body)) as unknown);
  expect(sent[0]).toMatchObject({
    snippet: { title: 'Nuevo', tags: ['uno'], categoryId: '22' },
    status: { privacyStatus: 'private', publishAt, embeddable: false },
  });
  expect(sent[1]).toMatchObject({ status: { privacyStatus: 'public' } });
  expect(sent[1]).not.toHaveProperty('status.publishAt');
});

test('un vídeo programado sube en privado con su hora', async () => {
  const publishAt = '2027-01-01T18:00:00Z';
  const { asked, fetcher } = answering(null, {
    headers: { location: 'https://www.googleapis.com/x' },
  });
  await createNetwork('youtube', config, fetcher)?.begin('permiso', { ...publication, publishAt });
  expect(JSON.parse(String(asked[0]?.init?.body))).toMatchObject({
    status: { privacyStatus: 'private', publishAt },
  });
});
