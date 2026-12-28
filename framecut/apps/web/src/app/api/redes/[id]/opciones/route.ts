import { readId, reply, withAccount } from '@/server/api';
import { publishOptions } from '@/server/social';

export const GET = (request: Request, { params }: RouteContext<'/api/redes/[id]/opciones'>) =>
  withAccount(
    request,
    async (ownerId) => reply(await publishOptions(ownerId, readId((await params).id))),
    'social',
  );
