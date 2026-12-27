import { openPart } from '@/server/shop';

export async function GET(
  _request: Request,
  { params }: RouteContext<'/tienda/[id]/[parte]/descargar'>,
) {
  const { id, parte } = await params;
  const opened = await openPart(id, parte);
  if (!opened?.part.file_name) return new Response(null, { status: 404 });
  return new Response(Buffer.from(opened.body, 'base64'), {
    headers: {
      'content-type': 'application/octet-stream',
      'content-disposition': `attachment; filename="${opened.part.file_name}"`,
      'cache-control': 'private, no-store',
    },
  });
}
