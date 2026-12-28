import { NextResponse } from 'next/server';
import type { NextRequest } from 'next/server';
import { cloudConfig } from './server/cloud';
import { createSessionClient, SESSION_COOKIE } from './server/supabase';

/**
 * Renueva la sesión caducada antes de que la usen la página o la API. No autoriza nada: eso lo comprueba
 * cada una por su cuenta.
 */
export async function proxy(request: NextRequest) {
  const { accounts } = cloudConfig();
  const hasSession = request.cookies.getAll().some(({ name }) => name.startsWith(SESSION_COOKIE));
  if (!accounts || !hasSession) return NextResponse.next();

  let response = NextResponse.next({ request });
  const client = createSessionClient(accounts, {
    getAll: () => request.cookies.getAll(),
    setAll(changes) {
      // En la petición, para lo que se ejecuta a continuación; en la respuesta, para el navegador.
      for (const { name, value } of changes) request.cookies.set(name, value);
      response = NextResponse.next({ request });
      for (const { name, value, options } of changes) response.cookies.set(name, value, options);
    },
  });
  await client.auth.getSession().catch(console.error);
  return response;
}

export const config = {
  matcher: [
    '/entrar',
    '/registro',
    '/recuperar/:path*',
    '/cuenta',
    '/panel/:path*',
    '/planes',
    '/tienda/:path*',
    '/api/((?!stripe).*)',
  ],
};
