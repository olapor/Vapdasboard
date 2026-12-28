import { readId, reply, withAccount } from '@/server/api';
import { listFiles } from '@/server/projects';
import { afterUploads } from '@/server/validation';

export const maxDuration = 300;

export const GET = (
  request: Request,
  { params }: RouteContext<'/api/nube/proyectos/[id]/archivos'>,
) =>
  withAccount(request, async () => {
    const files = await listFiles(readId((await params).id));
    // Un análisis interrumpido se retoma en cuanto alguien pregunta por él.
    if (files.some(({ status }) => status === 'processing')) afterUploads();
    return reply({ files });
  });
