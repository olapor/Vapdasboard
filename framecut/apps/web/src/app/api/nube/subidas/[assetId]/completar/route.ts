import { z } from 'zod';
import { readId, readJson, reply, withAccount } from '@/server/api';
import { uploadService } from '@/server/uploads';
import { afterUploads } from '@/server/validation';

/** El análisis se hace después de responder, dentro del tiempo de esta misma petición. */
export const maxDuration = 300;

const schema = z.strictObject({
  parts: z
    .array(
      z.strictObject({
        partNumber: z.int().positive(),
        etag: z.string().regex(/^"?[0-9A-Za-z-]{1,128}"?$/),
      }),
    )
    .max(10_000),
});

export const POST = (
  request: Request,
  { params }: RouteContext<'/api/nube/subidas/[assetId]/completar'>,
) =>
  withAccount(request, async (ownerId) => {
    const { parts } = await readJson(request, schema, 1024 ** 2);
    const assetId = readId((await params).assetId);
    const status = await uploadService().complete(ownerId, assetId, parts);
    afterUploads();
    return reply({ status });
  });
