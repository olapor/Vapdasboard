import 'server-only';
import { networkIdSchema } from '@framecut/cloud';
import type { NetworkId } from '@framecut/cloud';
import { NextResponse } from 'next/server';
import { cloudConfig, requireAccounts } from './cloud';

const COOKIE = 'framecut-red';

/** Vuelve a la pantalla de automatizar, con un aviso si hay algo que contar. */
export function backToAutomation(notice: 'conectada' | 'cancelada' | 'fallida') {
  return go(`/automatizar?aviso=${notice}`);
}

export function go(path: string) {
  const response = NextResponse.redirect(new URL(path, requireAccounts().siteUrl));
  response.headers.set('cache-control', 'no-store');
  // Solo sirve para una vuelta.
  response.cookies.set(COOKIE, '', { path: '/api/redes', maxAge: 0 });
  return response;
}

export const handshakeCookie = {
  name: COOKIE,
  options: () => ({
    path: '/api/redes',
    httpOnly: true,
    // `lax` y no `strict`: se vuelve desde la página de la red.
    sameSite: 'lax' as const,
    secure: requireAccounts().siteUrl.startsWith('https:'),
    maxAge: 600,
  }),
};

/** La red de la dirección, si existe y está encendida. */
export function enabledNetwork(value: string): NetworkId | undefined {
  const { data } = networkIdSchema.safeParse(value);
  return data && cloudConfig().social?.[data] ? data : undefined;
}
