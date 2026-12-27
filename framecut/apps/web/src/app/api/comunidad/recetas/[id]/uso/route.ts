import { readId, reply, withAccount } from '@/server/api';
import { countUse } from '@/server/community';

export const POST = (
  request: Request,
  { params }: RouteContext<'/api/comunidad/recetas/[id]/uso'>,
) =>
  withAccount(
    request,
    async () => {
      await countUse(readId((await params).id));
      return reply({});
    },
    'accounts',
  );
