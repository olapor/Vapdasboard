import { CloudError, publicationSchema } from '@framecut/cloud';
import { readId, readJson, reply, withAccount } from '@/server/api';
import { beginPublication, publicationStatus } from '@/server/social';

type Context = RouteContext<'/api/redes/[id]/publicaciones'>;

/** Cómo va lo que se acaba de subir. */
export const GET = (request: Request, { params }: Context) =>
  withAccount(
    request,
    async (ownerId) => {
      const publicationId = new URL(request.url).searchParams.get('publicacion');
      if (!publicationId || publicationId.length > 200) {
        throw new CloudError('invalid_request', 422);
      }
      return reply(await publicationStatus(ownerId, readId((await params).id), publicationId));
    },
    'social',
  );

export const POST = (request: Request, { params }: Context) =>
  withAccount(
    request,
    async (ownerId) => {
      const publication = await readJson(request, publicationSchema);
      return reply(await beginPublication(ownerId, readId((await params).id), publication), 201);
    },
    'social',
  );
