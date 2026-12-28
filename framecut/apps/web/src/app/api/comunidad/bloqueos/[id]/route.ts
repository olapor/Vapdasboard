import { readId, reply, withAccount } from '@/server/api';
import { unblock } from '@/server/community';

export const DELETE = (
  request: Request,
  { params }: RouteContext<'/api/comunidad/bloqueos/[id]'>,
) =>
  withAccount(
    request,
    async () => {
      await unblock(readId((await params).id));
      return reply({});
    },
    'accounts',
  );
