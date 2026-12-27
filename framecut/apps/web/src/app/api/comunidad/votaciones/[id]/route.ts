import { readId, reply, withAccount } from '@/server/api';
import { removePost } from '@/server/community';

export const DELETE = (
  request: Request,
  { params }: RouteContext<'/api/comunidad/votaciones/[id]'>,
) =>
  withAccount(
    request,
    async () => {
      await removePost('poll', readId((await params).id));
      return reply({});
    },
    'accounts',
  );
