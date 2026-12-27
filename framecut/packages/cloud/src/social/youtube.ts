import { z } from 'zod';
import type { SocialCredentials, SocialNetwork } from './network';
import type { NetworkContext } from './networks';
import { createYouTubeChannel } from './youtube-channel';
import { assertHost, form, request, socialError } from './request';

const API = 'https://www.googleapis.com';
const TOKENS = 'https://oauth2.googleapis.com';
/** Subir, cambiar lo publicado y contestar comentarios. Google no ofrece uno más pequeño que baste. */
const SCOPES = ['https://www.googleapis.com/auth/youtube.force-ssl'];
const MAX_TITLE = 100;

const tokenSchema = z.object({
  access_token: z.string(),
  expires_in: z.number(),
  refresh_token: z.string().optional(),
});
const errorSchema = z.object({
  error: z.object({ errors: z.array(z.object({ reason: z.string() })).default([]) }),
});

/** La primera línea es el título; YouTube no admite ángulos ni que quede vacío. */
export function splitText(text: string): { title: string; description: string } {
  const clean = text.replaceAll(/[<>]/g, '').trim();
  const [first = ''] = clean.split('\n');
  const title = Array.from(first).slice(0, MAX_TITLE).join('').trim();
  return { title: title === '' ? 'Vídeo' : title, description: clean };
}

export function createYouTube({ app, fetch, now, at }: NetworkContext): SocialNetwork {
  const tokens = async (
    values: Record<string, string>,
    previous?: SocialCredentials,
  ): Promise<SocialCredentials> => {
    const { response, body } = await request(
      fetch,
      at(TOKENS, '/token'),
      form({ client_id: app.clientId, client_secret: app.clientSecret, ...values }),
    );
    const parsed = tokenSchema.safeParse(body);
    const refreshToken = parsed.data?.refresh_token ?? previous?.refreshToken;
    if (response.status >= 500) throw new Error(`Google no responde (${response.status})`);
    if (!response.ok || !parsed.success || !refreshToken)
      throw socialError('social_reconnect', 409);
    return {
      accessToken: parsed.data.access_token,
      refreshToken,
      expiresAt: now() + parsed.data.expires_in * 1000,
    };
  };

  const fail = (status: number, body: unknown): never => {
    const reasons =
      errorSchema.safeParse(body).data?.error.errors.map(({ reason }) => reason) ?? [];
    if (
      status === 401 ||
      reasons.includes('youtubeSignupRequired') ||
      reasons.includes('insufficientPermissions')
    ) {
      throw socialError('social_reconnect', 409);
    }
    const limits = ['quotaExceeded', 'uploadLimitExceeded', 'rateLimitExceeded'];
    if (status === 429 || reasons.some((reason) => limits.includes(reason))) {
      throw socialError('social_limit', 429);
    }
    throw socialError('social_rejected');
  };

  const channel = createYouTubeChannel(async (accessToken, path, change) => {
    const { response, body } = await request(fetch, at(API, path), {
      method: change?.method ?? 'GET',
      headers: {
        authorization: `Bearer ${accessToken}`,
        ...(change && { 'content-type': 'application/json; charset=UTF-8' }),
      },
      ...(change && { body: JSON.stringify(change.body) }),
    });
    return response.ok ? body : fail(response.status, body);
  });

  return {
    channel,
    authorizeUrl({ redirect, state, challenge }) {
      const url = at('https://accounts.google.com', '/o/oauth2/v2/auth');
      url.search = new URLSearchParams({
        client_id: app.clientId,
        redirect_uri: redirect,
        response_type: 'code',
        scope: SCOPES.join(' '),
        // Sin esto no hay permiso duradero, y habría que conectar la cuenta cada hora.
        access_type: 'offline',
        prompt: 'consent select_account',
        state,
        code_challenge: challenge,
        code_challenge_method: 'S256',
      }).toString();
      return url.href;
    },
    exchange: ({ code, redirect, verifier }) =>
      tokens({
        grant_type: 'authorization_code',
        ...{ code, redirect_uri: redirect, code_verifier: verifier },
      }),
    refresh: (credentials) =>
      tokens({ grant_type: 'refresh_token', refresh_token: credentials.refreshToken }, credentials),
    async revoke({ refreshToken }) {
      await request(fetch, at(TOKENS, '/revoke'), form({ token: refreshToken }));
    },
    async account(accessToken) {
      const { response, body } = await request(
        fetch,
        at(API, '/youtube/v3/channels?part=snippet&mine=true'),
        { headers: { authorization: `Bearer ${accessToken}` } },
      );
      if (!response.ok) fail(response.status, body);
      const { items } = z
        .object({
          items: z
            .array(z.object({ id: z.string(), snippet: z.object({ title: z.string() }) }))
            .default([]),
        })
        .parse(body);
      const [channel] = items;
      // Una cuenta de Google puede no tener canal.
      if (!channel) throw socialError('social_rejected', 409);
      return { id: channel.id, name: channel.snippet.title };
    },
    options: () =>
      Promise.resolve({ privacies: ['public', 'unlisted', 'private'], schedule: true }),
    async begin(accessToken, publication) {
      const { title, description } = splitText(publication.text);
      const { privacy, publishAt } = publication;
      if (privacy === 'friends' || privacy === 'followers')
        throw socialError('social_rejected', 422);
      const { response, body } = await request(
        fetch,
        at(API, '/upload/youtube/v3/videos?uploadType=resumable&part=snippet,status'),
        {
          method: 'POST',
          headers: {
            authorization: `Bearer ${accessToken}`,
            'content-type': 'application/json; charset=UTF-8',
            'x-upload-content-length': String(publication.bytes),
            'x-upload-content-type': 'video/mp4',
          },
          body: JSON.stringify({
            snippet: { title, description, categoryId: '22' },
            status: {
              // Programado significa privado hasta su hora, y público desde entonces.
              privacyStatus: publishAt ? 'private' : privacy,
              ...(publishAt && { publishAt }),
              selfDeclaredMadeForKids: publication.madeForKids,
            },
          }),
        },
      );
      const location = response.headers.get('location');
      if (!response.ok || !location) return fail(response.status, body);
      return { url: location };
    },
    async send(session, chunk, { first, last, total }) {
      const url = assertHost(session, (host) => host === 'www.googleapis.com', at(API, '/'));
      const { response, body } = await request(fetch, url, {
        method: 'PUT',
        headers: {
          'content-type': 'video/mp4',
          'content-range': `bytes ${first}-${last}/${total}`,
        },
        body: chunk,
        signal: AbortSignal.timeout(120_000),
      });
      if (response.status === 308) return { done: false };
      if (!response.ok) return fail(response.status, body);
      const { id } = z.object({ id: z.string() }).parse(body);
      return { done: true, url: `https://youtu.be/${encodeURIComponent(id)}` };
    },
    // Al terminar de subirlo ya está en el canal: lo que tarde en procesarse es cosa suya.
    status: () => Promise.resolve({ status: 'published' }),
  };
}
