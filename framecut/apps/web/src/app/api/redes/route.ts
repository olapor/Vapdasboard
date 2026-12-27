import { reply, withAccount } from '@/server/api';
import { listConnections } from '@/server/social';

export const GET = (request: Request) =>
  withAccount(
    request,
    async (ownerId) => reply({ accounts: await listConnections(ownerId) }),
    'social',
  );
