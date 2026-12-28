import { videoChangesSchema, videoIdSchema } from '@framecut/cloud';
import { readId, readJson, reply, withAccount } from '@/server/api';
import { updateVideo } from '@/server/social';

type Context = RouteContext<'/api/redes/[id]/videos/[video]'>;

export const PATCH = (request: Request, { params }: Context) =>
  withAccount(
    request,
    async (ownerId) => {
      const { id, video } = await params;
      const changes = await readJson(request, videoChangesSchema);
      await updateVideo(ownerId, readId(id), videoIdSchema.parse(video), changes);
      return reply({});
    },
    'social',
  );
