'use client';

import { useEffect } from 'react';
import { createStore, useStore } from 'zustand';
import { z } from 'zod';
import { useCloudFeatures } from './cloud-features';

const responseSchema = z.object({
  account: z.object({ id: z.string(), email: z.string(), passkeys: z.boolean() }).nullable(),
});

export type SessionState =
  /** Todavía no se sabe, o no hay conexión para saberlo. */
  | { status: 'unknown' }
  | { status: 'anonymous' }
  | { status: 'signed-in'; id: string; email: string; passkeys: boolean };

/** No se guarda en el dispositivo: solo existe mientras la página está abierta. */
export const sessionStore = createStore<SessionState>(() => ({ status: 'unknown' }));

export async function refreshSession(): Promise<void> {
  try {
    const response = await fetch('/api/sesion', { cache: 'no-store' });
    if (!response.ok) return;
    const { account } = responseSchema.parse(await response.json());
    sessionStore.setState(
      account ? { status: 'signed-in', ...account } : { status: 'anonymous' },
      true,
    );
  } catch {
    // Sin conexión no hay cuenta que consultar, y nada de lo local depende de ella.
  }
}

export function useAccountSession(): SessionState {
  const { accounts } = useCloudFeatures();
  const session = useStore(sessionStore);
  useEffect(() => {
    if (!accounts) return;
    void refreshSession();
    // Se puede haber entrado o salido en otra pestaña, o recuperado la conexión.
    const onReturn = () => {
      if (document.visibilityState === 'visible') void refreshSession();
    };
    document.addEventListener('visibilitychange', onReturn);
    window.addEventListener('online', onReturn);
    return () => {
      document.removeEventListener('visibilitychange', onReturn);
      window.removeEventListener('online', onReturn);
    };
  }, [accounts]);
  return session;
}
