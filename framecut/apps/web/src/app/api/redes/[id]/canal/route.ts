import { readId, reply, withAccount } from '@/server/api';
import { channelOverview } from '@/server/social';

export const GET = (request: Request, { params }: RouteContext<'/api/redes/[id]/canal'>) =>
  withAccount(
    request,
    async (ownerId) => reply(await channelOverview(ownerId, readId((await params).id))),
    'social',
  );
