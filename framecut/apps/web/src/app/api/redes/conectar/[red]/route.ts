import { NextResponse } from 'next/server';
import { currentUser } from '@/server/session';
import { startConnection } from '@/server/social';
import { enabledNetwork, go, handshakeCookie } from '@/server/social-handshake';

/** Lleva a la página de la red, donde se da el permiso. Aquí nunca se pide su contraseña. */
export async function GET(request: Request, { params }: RouteContext<'/api/redes/conectar/[red]'>) {
  const network = enabledNetwork((await params).red);
  if (!network) return new NextResponse(null, { status: 404 });
  const user = await currentUser();
  if (!user) return go('/entrar?seguir=/automatizar');
  const from = new URL(request.url).searchParams.get('desde') === 'canal' ? 'canal' : 'automatizar';
  const { url, cookie } = await startConnection(user.id, network, from);
  const response = NextResponse.redirect(url);
  response.headers.set('cache-control', 'no-store');
  response.cookies.set(handshakeCookie.name, cookie, handshakeCookie.options());
  return response;
}
