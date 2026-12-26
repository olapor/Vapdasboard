import { readId, reply, withAccount } from '@/server/api';
import { uploadService } from '@/server/uploads';

/** Dirección de descarga que caduca a los diez minutos, tras comprobar de quién es el archivo. */
export const GET = (request: Request, { params }: RouteContext<'/api/nube/archivos/[assetId]'>) =>
  withAccount(request, async (ownerId) => {
    const url = await uploadService().signDownload(ownerId, readId((await params).assetId));
    return reply({ url });
  });
