import { readJson, reply, withAccount } from '@/server/api';
import { join, joinSchema, readMe } from '@/server/community';

export const GET = (request: Request) =>
  withAccount(request, async () => reply(await readMe()), 'accounts');

export const POST = (request: Request) =>
  withAccount(
    request,
    async () => {
      await join(await readJson(request, joinSchema));
      return reply(await readMe(), 201);
    },
    'accounts',
  );
