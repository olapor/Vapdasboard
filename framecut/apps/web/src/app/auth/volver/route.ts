import type { NextRequest } from 'next/server';
import { NextResponse } from 'next/server';
import { cloudConfig } from '@/server/cloud';
import { safeDestination } from '@/server/safe-destination';
import { sessionClient } from '@/server/session';

/**
 * Vuelta desde un enlace del correo o desde Google. El código solo sirve una vez y en el navegador que lo
 * pidió, que guarda la otra mitad en una cookie.
 */
export async function GET(request: NextRequest) {
  const { accounts } = cloudConfig();
  if (!accounts) return new NextResponse(null, { status: 404 });
  const { searchParams } = request.nextUrl;
  const go = (path: string) => {
    const response = NextResponse.redirect(new URL(path, accounts.siteUrl));
    response.headers.set('cache-control', 'no-store');
    return response;
  };
  const purpose = searchParams.get('para');
  const failed = { registro: '/entrar', recuperar: '/recuperar' }[purpose ?? ''] ?? '/entrar';
  const code = searchParams.get('code');
  if (!code) return go(`${failed}?aviso=${purpose === 'google' ? 'google' : 'caducado'}`);

  const { error } = await (await sessionClient()).auth.exchangeCodeForSession(code);
  if (error) {
    // Con el correo de alta, llegar hasta aquí significa que ya está confirmado, aunque sea en otro equipo.
    if (purpose === 'registro') return go('/entrar?aviso=confirmado');
    return go(`${failed}?aviso=${purpose === 'google' ? 'google' : 'otro-navegador'}`);
  }
  if (purpose === 'recuperar') return go('/recuperar/nueva');
  const destination = safeDestination(searchParams.get('seguir'));
  return go(
    purpose === 'registro' && destination === '/' ? '/cuenta?aviso=confirmado' : destination,
  );
}
