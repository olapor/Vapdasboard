import { NextResponse } from 'next/server';
import type { NextRequest } from 'next/server';
import { CloudError } from '@framecut/cloud';
import { currentUser } from '@/server/session';
import { finishConnection } from '@/server/social';
import { backToAutomation, enabledNetwork, go, handshakeCookie } from '@/server/social-handshake';

export async function GET(
  request: NextRequest,
  { params }: RouteContext<'/api/redes/volver/[red]'>,
) {
  const network = enabledNetwork((await params).red);
  if (!network) return new NextResponse(null, { status: 404 });
  const user = await currentUser();
  if (!user) return go('/entrar?seguir=/automatizar');
  const { searchParams } = request.nextUrl;
  const code = searchParams.get('code');
  const state = searchParams.get('state');
  const cookie = request.cookies.get(handshakeCookie.name)?.value;
  if (!code || !state || !cookie) return backToAutomation('cancelada');
  try {
    const from = await finishConnection(user.id, network, { cookie, state, code });
    return from === 'canal' ? go('/canal') : backToAutomation('conectada');
  } catch (error) {
    console.error('Conectar una red', error instanceof CloudError ? error.code : error);
    return backToAutomation('fallida');
  }
}
