import { readId, reply, withAccount } from '@/server/api';
import { removeConnection } from '@/server/social';

export const DELETE = (request: Request, { params }: RouteContext<'/api/redes/[id]'>) =>
  withAccount(
    request,
    async (ownerId) => {
      await removeConnection(ownerId, readId((await params).id));
      return reply({});
    },
    'social',
  );
