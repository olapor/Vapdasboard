import { z } from 'zod';
import { readId, readJson, reply, withAccount } from '@/server/api';
import { uploadService } from '@/server/uploads';

export const POST = (
  request: Request,
  { params }: RouteContext<'/api/nube/subidas/[assetId]/partes'>,
) =>
  withAccount(request, async (ownerId) => {
    const { parts } = await readJson(request, z.strictObject({ parts: z.array(z.int()).max(32) }));
    return reply({
      parts: await uploadService().signParts(ownerId, readId((await params).assetId), parts),
    });
  });
