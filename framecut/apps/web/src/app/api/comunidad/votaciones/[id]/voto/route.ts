import { z } from 'zod';
import { readId, readJson, reply, withAccount } from '@/server/api';
import { optionSchema, vote } from '@/server/community';

export const POST = (
  request: Request,
  { params }: RouteContext<'/api/comunidad/votaciones/[id]/voto'>,
) =>
  withAccount(
    request,
    async () => {
      const { option } = await readJson(request, z.object({ option: optionSchema }));
      return reply(await vote(readId((await params).id), option));
    },
    'accounts',
  );
