import { readJson, reply, withAccount } from '@/server/api';
import { report, reportSchema } from '@/server/community';

export const POST = (request: Request) =>
  withAccount(
    request,
    async () => {
      await report(await readJson(request, reportSchema));
      return reply({}, 201);
    },
    'accounts',
  );
