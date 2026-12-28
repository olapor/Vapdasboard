import { z } from 'zod';
import { readJson, reply, withAccount } from '@/server/api';
import { block } from '@/server/community';

export const POST = (request: Request) =>
  withAccount(
    request,
    async () => {
      await block((await readJson(request, z.object({ member: z.uuid() }))).member);
      return reply({}, 201);
    },
    'accounts',
  );
