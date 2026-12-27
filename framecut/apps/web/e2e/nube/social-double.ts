import { createHash } from 'node:crypto';
import { createServer } from 'node:http';
import type { IncomingMessage } from 'node:http';
import type { AddressInfo } from 'node:net';

interface Video {
  id: string;
  snippet: Record<string, unknown>;
  status: Record<string, unknown>;
  bytes: number;
  expected: number;
}

/**
 * Sustituto de Google, YouTube y TikTok para las pruebas. No son ellos: imita las operaciones que se usan, comprueba
 * los permisos y las reglas de las subidas a trozos, en código propio.
 */
export async function startSocialDouble() {
  const videos = new Map<string, Video>();
  const posts = new Map<string, { info: Record<string, unknown>; bytes: number; total: number }>();
  const replies: { parent: string; text: string }[] = [];
  const challenges = new Map<string, string>();
  const valid = new Set<string>();
  let serial = 0;

  const server = createServer((request, response) => {
    void read(request).then((body) => {
      const { pathname, searchParams } = new URL(request.url ?? '', url);
      const json = (status: number, value: unknown, headers: Record<string, string> = {}) =>
        response
          .writeHead(status, { 'content-type': 'application/json', ...headers })
          .end(JSON.stringify(value));
      const form = () => new URLSearchParams(body.toString());
      const parsed = () => JSON.parse(body.toString()) as Record<string, Record<string, unknown>>;
      const grant = () => {
        const access = `permiso-${++serial}`;
        valid.add(access);
        return { access_token: access, expires_in: 3600, refresh_token: `renovar-${serial}` };
      };

      // La persona acepta en cuanto se abre la página.
      if (pathname === '/o/oauth2/v2/auth' || pathname === '/v2/auth/authorize/') {
        const code = `codigo-${++serial}`;
        challenges.set(code, searchParams.get('code_challenge') ?? '');
        const back = new URL(searchParams.get('redirect_uri') ?? '');
        back.search = new URLSearchParams({
          code,
          state: searchParams.get('state') ?? '',
        }).toString();
        return void response.writeHead(302, { location: back.href }).end();
      }
      if (pathname === '/token') {
        const sent = form();
        const digest = createHash('sha256')
          .update(sent.get('code_verifier') ?? '')
          .digest('base64url');
        const known = challenges.get(sent.get('code') ?? '');
        if (sent.get('grant_type') === 'authorization_code' && known !== digest) {
          return void json(400, { error: 'invalid_grant' });
        }
        return void json(200, grant());
      }
      if (pathname === '/v2/oauth/token/') return void json(200, grant());
      if (pathname === '/revoke' || pathname === '/v2/oauth/revoke/') return void json(200, {});

      // Subir un trozo solo necesita la dirección.
      const range = /^bytes (\d+)-(\d+)\/(\d+)$/.exec(request.headers['content-range'] ?? '');
      if (request.method === 'PUT' && range) {
        const [, first, last, total] = range.map(Number);
        const id = searchParams.get('id') ?? '';
        const target = videos.get(id) ?? posts.get(id);
        if (!target || first !== target.bytes || (last ?? 0) - (first ?? 0) + 1 !== body.length) {
          return void json(400, {});
        }
        target.bytes += body.length;
        const complete = target.bytes === total;
        if (videos.has(id)) return void (complete ? json(200, { id }) : json(308, {}));
        return void json(complete ? 201 : 206, {});
      }

      const token = request.headers.authorization?.replace('Bearer ', '') ?? '';
      if (!valid.has(token)) return void json(401, { error: { code: 'access_token_invalid' } });
      const ok = (data: unknown) => json(200, { data, error: { code: 'ok' } });
      switch (pathname) {
        case '/youtube/v3/channels':
          return void json(200, {
            items: [
              {
                id: 'UCpruebas',
                snippet: { title: 'Canal de pruebas' },
                statistics: { subscriberCount: '1234', viewCount: '56789' },
                contentDetails: { relatedPlaylists: { uploads: 'UUpruebas' } },
              },
            ],
          });
        case '/youtube/v3/playlistItems':
          return void json(200, {
            items: [...videos.keys()].map((videoId) => ({ contentDetails: { videoId } })),
          });
        case '/upload/youtube/v3/videos': {
          const id = `video-${++serial}`;
          const { snippet = {}, status = {} } = parsed();
          const expected = Number(request.headers['x-upload-content-length']);
          videos.set(id, { id, snippet, status, bytes: 0, expected });
          return void json(200, {}, { location: `${url}/upload/youtube/v3/videos?id=${id}` });
        }
        case '/youtube/v3/videos': {
          if (request.method === 'PUT') {
            const sent = parsed();
            const video = videos.get(String(sent['id']));
            if (!video) return void json(404, {});
            Object.assign(video, { snippet: sent['snippet'], status: sent['status'] });
            return void json(200, {});
          }
          const wanted = (searchParams.get('id') ?? '').split(',');
          return void json(200, {
            items: [...videos.values()]
              .filter(({ id }) => wanted.includes(id))
              .map(({ id, snippet, status }) => ({
                id,
                snippet: { publishedAt: '2026-12-27T17:00:00Z', ...snippet },
                status,
                statistics: { viewCount: '321', likeCount: '45', commentCount: '1' },
              })),
          });
        }
        case '/youtube/v3/commentThreads':
          return void json(200, {
            items: [
              {
                snippet: {
                  topLevelComment: {
                    id: 'comentario1',
                    snippet: {
                      authorDisplayName: 'Persona de prueba',
                      textDisplay: 'Muy <b>bueno</b>',
                      publishedAt: '2026-12-27T17:10:00Z',
                      likeCount: 2,
                    },
                  },
                },
                replies: {
                  comments: replies.map(({ text }, index) => ({
                    id: `respuesta${index}`,
                    snippet: {
                      authorDisplayName: 'Canal de pruebas',
                      textDisplay: text,
                      publishedAt: '2026-12-27T17:20:00Z',
                      likeCount: 0,
                    },
                  })),
                },
              },
            ],
          });
        case '/youtube/v3/comments': {
          const { snippet = {} } = parsed();
          replies.push({
            parent: String(snippet['parentId']),
            text: String(snippet['textOriginal']),
          });
          return void json(200, {});
        }
        case '/v2/post/publish/creator_info/query/':
          return void ok({
            creator_username: 'pruebas',
            privacy_level_options: ['PUBLIC_TO_EVERYONE', 'SELF_ONLY'],
            ...{ comment_disabled: false, duet_disabled: true, stitch_disabled: false },
          });
        case '/v2/post/publish/video/init/': {
          const id = `post-${++serial}`;
          const { post_info: info = {}, source_info: source = {} } = parsed();
          posts.set(id, { info, bytes: 0, total: Number(source['video_size']) });
          return void ok({ publish_id: id, upload_url: `${url}/subir?id=${id}` });
        }
        case '/v2/post/publish/status/fetch/': {
          const post = posts.get(String(parsed()['publish_id']));
          return void ok({ status: post?.bytes === post?.total ? 'PUBLISH_COMPLETE' : 'FAILED' });
        }
        default:
          return void json(404, {});
      }
    });
  });
  await new Promise<void>((done) => server.listen(0, '127.0.0.1', done));
  const url = `http://127.0.0.1:${(server.address() as AddressInfo).port}`;
  return {
    url,
    close: () => server.close(),
    state: () => ({ videos: [...videos.values()], posts: [...posts.values()], replies }),
  };
}

async function read(request: IncomingMessage): Promise<Buffer> {
  const chunks: Buffer[] = [];
  for await (const chunk of request) chunks.push(chunk as Buffer);
  return Buffer.concat(chunks);
}
