import { readId, withAccount } from '@/server/api';
import { optionSchema, readImage } from '@/server/community';

/** Una miniatura. El tipo sale de sus bytes, y el navegador no puede tomarla por otra cosa. */
export const GET = (
  request: Request,
  { params }: RouteContext<'/api/comunidad/votaciones/[id]/imagen/[opcion]'>,
) =>
  withAccount(
    request,
    async () => {
      const { id, opcion } = await params;
      const { type, bytes } = await readImage(readId(id), optionSchema.parse(opcion));
      return new Response(bytes, {
        headers: {
          'content-type': type,
          'x-content-type-options': 'nosniff',
          'content-disposition': 'inline',
          // Nunca cambia, pero es de quien ha entrado: con otra cuenta hay que volver a pedirla.
          'cache-control': 'private, max-age=3600',
          vary: 'Cookie',
        },
      });
    },
    'accounts',
  );
