import { CloudError, MAX_CHUNK_BYTES } from '@framecut/cloud';
import { TICKET_HEADER } from '@/data/social-types';
import { reply, withAccount } from '@/server/api';
import { readLimited } from '@/server/body';
import { sendChunk } from '@/server/social';

/** Un trozo del vídeo, de camino a la red. */
export const PUT = (request: Request) =>
  withAccount(
    request,
    async (ownerId) => {
      const ticket = request.headers.get(TICKET_HEADER);
      const first = Number(new URL(request.url).searchParams.get('desde'));
      if (!ticket || !Number.isSafeInteger(first) || first < 0) {
        throw new CloudError('invalid_request', 422);
      }
      const chunk = await readLimited(request, MAX_CHUNK_BYTES);
      if (!chunk) throw new CloudError('file_too_large', 413);
      return reply(await sendChunk(ownerId, ticket, first, new Uint8Array(chunk)));
    },
    'social',
  );
