import { uploadRequestSchema } from '@framecut/cloud';
import { readJson, reply, withAccount } from '@/server/api';
import { afterCleanup } from '@/server/maintenance';
import { uploadService } from '@/server/uploads';

/** Reserva el espacio y abre la subida. Las cuotas las decide la base de datos. */
export const POST = (request: Request) =>
  withAccount(request, async (ownerId) => {
    const plan = await uploadService().begin(ownerId, await readJson(request, uploadRequestSchema));
    // De paso, libera lo que otras subidas dejaron a medias.
    afterCleanup();
    return reply(plan);
  });
