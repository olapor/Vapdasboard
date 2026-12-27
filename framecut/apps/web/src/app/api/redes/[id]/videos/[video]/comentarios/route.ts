import { replySchema, videoIdSchema } from '@framecut/cloud';
import { readId, readJson, reply, withAccount } from '@/server/api';
import { replyToComment, videoComments } from '@/server/social';

type Context = RouteContext<'/api/redes/[id]/videos/[video]/comentarios'>;

export const GET = (request: Request, { params }: Context) =>
  withAccount(
    request,
    async (ownerId) => {
      const { id, video } = await params;
      const comments = await videoComments(ownerId, readId(id), videoIdSchema.parse(video));
      return reply({ comments });
    },
    'social',
  );

/** Contesta a un comentario. La red comprueba que la cuenta puede hacerlo. */
export const POST = (request: Request, { params }: Context) =>
  withAccount(
    request,
    async (ownerId) => {
      const { id, video } = await params;
      videoIdSchema.parse(video);
      const { commentId, text } = await readJson(request, replySchema);
      await replyToComment(ownerId, readId(id), commentId, text);
      return reply({}, 201);
    },
    'social',
  );
