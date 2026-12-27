import { reply, withAccount } from '@/server/api';
import { myPolls } from '@/server/community';

export const GET = (request: Request) =>
  withAccount(request, async () => reply({ polls: await myPolls() }), 'accounts');
