import { z } from 'zod';
import { CHUNK_BYTES, chunkCount } from './network';
import type { Privacy, SocialCredentials, SocialNetwork } from './network';
import type { NetworkContext } from './networks';
import { assertHost, form, request, socialError } from './request';

const API = 'https://open.tiktokapis.com';
const MAX_CAPTION = 2200;

const LEVELS = {
  PUBLIC_TO_EVERYONE: 'public',
  MUTUAL_FOLLOW_FRIENDS: 'friends',
  FOLLOWER_OF_CREATOR: 'followers',
  SELF_ONLY: 'private',
} as const satisfies Record<string, Privacy>;

const tokenSchema = z.object({
  access_token: z.string(),
  expires_in: z.number(),
  refresh_token: z.string(),
});
const creatorSchema = z.object({
  creator_username: z.string(),
  privacy_level_options: z.array(z.string()),
  comment_disabled: z.boolean(),
  duet_disabled: z.boolean(),
  stitch_disabled: z.boolean(),
  max_video_post_duration_sec: z.number().optional(),
});
const answerSchema = z.object({
  data: z.unknown(),
  error: z.object({ code: z.string() }),
});

export function createTikTok({ app, fetch, now, at }: NetworkContext): SocialNetwork {
  const client = { client_key: app.clientId, client_secret: app.clientSecret };
  const tokens = async (values: Record<string, string>): Promise<SocialCredentials> => {
    const { response, body } = await request(
      fetch,
      at(API, '/v2/oauth/token/'),
      form({ ...client, ...values }),
    );
    if (response.status >= 500) throw new Error(`TikTok no responde (${response.status})`);
    // Un rechazo también puede venir con estado 200.
    const parsed = tokenSchema.safeParse(body);
    if (!parsed.success) throw socialError('social_reconnect', 409);
    return {
      accessToken: parsed.data.access_token,
      refreshToken: parsed.data.refresh_token,
      expiresAt: now() + parsed.data.expires_in * 1000,
    };
  };

  const call = async (path: string, accessToken: string, payload: unknown): Promise<unknown> => {
    const { response, body } = await request(fetch, at(API, path), {
      method: 'POST',
      headers: {
        authorization: `Bearer ${accessToken}`,
        'content-type': 'application/json; charset=UTF-8',
      },
      body: JSON.stringify(payload),
    });
    const answer = answerSchema.safeParse(body).data;
    if (response.ok && answer?.error.code === 'ok') return answer.data;
    switch (answer?.error.code) {
      case 'access_token_invalid':
      case 'scope_not_authorized':
        throw socialError('social_reconnect', 409);
      case 'spam_risk_too_many_posts':
      case 'reached_active_user_cap':
      case 'rate_limit_exceeded':
        throw socialError('social_limit', 429);
      case 'unaudited_client_can_only_post_to_private_accounts':
        throw socialError('social_not_reviewed', 409);
      default:
        throw socialError('social_rejected');
    }
  };
  const creator = async (accessToken: string) =>
    creatorSchema.parse(await call('/v2/post/publish/creator_info/query/', accessToken, {}));

  return {
    authorizeUrl({ redirect, state }) {
      const url = at('https://www.tiktok.com', '/v2/auth/authorize/');
      url.search = new URLSearchParams({
        client_key: app.clientId,
        redirect_uri: redirect,
        response_type: 'code',
        scope: 'user.info.basic,video.publish',
        state,
      }).toString();
      return url.href;
    },
    exchange: ({ code, redirect }) =>
      tokens({ grant_type: 'authorization_code', code, redirect_uri: redirect }),
    refresh: ({ refreshToken }) =>
      tokens({ grant_type: 'refresh_token', refresh_token: refreshToken }),
    async revoke({ accessToken }) {
      await request(fetch, at(API, '/v2/oauth/revoke/'), form({ ...client, token: accessToken }));
    },
    async account(accessToken) {
      const { creator_username: name } = await creator(accessToken);
      return { id: name, name: `@${name}` };
    },
    async options(accessToken) {
      const info = await creator(accessToken);
      return {
        privacies: info.privacy_level_options.flatMap((level) =>
          level in LEVELS ? [LEVELS[level as keyof typeof LEVELS]] : [],
        ),
        interactions: {
          comment: !info.comment_disabled,
          duet: !info.duet_disabled,
          stitch: !info.stitch_disabled,
        },
        ...(info.max_video_post_duration_sec !== undefined && {
          maxSeconds: info.max_video_post_duration_sec,
        }),
      };
    },
    async begin(accessToken, { text, privacy, allow, bytes }) {
      const level = Object.entries(LEVELS).find(([, value]) => value === privacy)?.[0];
      if (!level) throw socialError('social_rejected', 422);
      const count = chunkCount(bytes);
      const data = await call('/v2/post/publish/video/init/', accessToken, {
        post_info: {
          title: text.trim().slice(0, MAX_CAPTION),
          privacy_level: level,
          disable_comment: !allow.comment,
          disable_duet: !allow.duet,
          disable_stitch: !allow.stitch,
          brand_content_toggle: false,
          brand_organic_toggle: false,
        },
        source_info: {
          source: 'FILE_UPLOAD',
          video_size: bytes,
          chunk_size: count === 1 ? bytes : CHUNK_BYTES,
          total_chunk_count: count,
        },
      });
      const { publish_id: publicationId, upload_url: url } = z
        .object({ publish_id: z.string(), upload_url: z.string() })
        .parse(data);
      return { url, publicationId };
    },
    async send(session, chunk, { first, last, total }) {
      const own = (host: string) => host.endsWith('.tiktokapis.com');
      const { response } = await request(fetch, assertHost(session, own, at(API, '/')), {
        method: 'PUT',
        headers: {
          'content-type': 'video/mp4',
          'content-range': `bytes ${first}-${last}/${total}`,
        },
        body: chunk,
        signal: AbortSignal.timeout(120_000),
      });
      if (response.status === 206) return { done: false };
      if (!response.ok) throw socialError('social_rejected');
      return { done: true };
    },
    async status(accessToken, publicationId) {
      const data = await call('/v2/post/publish/status/fetch/', accessToken, {
        publish_id: publicationId,
      });
      const { status } = z.object({ status: z.string() }).parse(data);
      if (status === 'PUBLISH_COMPLETE') return { status: 'published' };
      return { status: status === 'FAILED' ? 'rejected' : 'processing' };
    },
  };
}
