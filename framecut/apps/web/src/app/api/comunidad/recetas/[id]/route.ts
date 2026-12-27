import { readId, reply, withAccount } from '@/server/api';
import { removePost } from '@/server/community';

export const DELETE = (request: Request, { params }: RouteContext<'/api/comunidad/recetas/[id]'>) =>
  withAccount(
    request,
    async () => {
      await removePost('recipe', readId((await params).id));
      return reply({});
    },
    'accounts',
  );
