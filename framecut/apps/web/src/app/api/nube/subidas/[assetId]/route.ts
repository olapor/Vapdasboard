import { readId, reply, withAccount } from '@/server/api';
import { afterCleanup } from '@/server/maintenance';
import { uploadService } from '@/server/uploads';

export const DELETE = (request: Request, { params }: RouteContext<'/api/nube/subidas/[assetId]'>) =>
  withAccount(request, async (ownerId) => {
    await uploadService().cancel(ownerId, readId((await params).assetId));
    afterCleanup();
    return reply({});
  });
