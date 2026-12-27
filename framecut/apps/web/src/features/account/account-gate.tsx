'use client';

import { useEffect, useState } from 'react';
import type { ReactNode } from 'react';
import { Welcome } from '@/features/automation/welcome';
import { useMessages } from '@/i18n';
import { LogoMark } from '@/ui/logo';
import { useCloudFeatures } from './cloud-features';
import { useAccountSession } from './session-store';

/** Lo que se espera a saber quién es. Después se deja pasar: una avería no debe dejar a nadie sin sus proyectos. */
const PATIENCE_MS = 5000;

interface AccountGateProps {
  /** Adónde ir después de entrar. */
  destination: string;
  /** Una vez dentro, no se echa a nadie: se perdería lo que está haciendo. */
  once?: boolean;
  children: ReactNode;
}

/**
 * Pide entrar con la cuenta. Va en el navegador y no en el servidor porque estas pantallas se guardan para usarse
 * sin conexión, y ahí no hay a quién preguntar.
 */
export function AccountGate({ destination, once = false, children }: AccountGateProps) {
  const { accounts } = useCloudFeatures();
  const { status } = useAccountSession();
  const t = useMessages();
  const [impatient, setImpatient] = useState(false);
  const [entered, setEntered] = useState(false);
  useEffect(() => {
    const timer = setTimeout(() => setImpatient(true), navigator.onLine ? PATIENCE_MS : 0);
    return () => clearTimeout(timer);
  }, []);
  const allowed = !accounts || status === 'signed-in' || (status === 'unknown' && impatient);
  if (once && allowed && !entered) setEntered(true);
  if (allowed || (once && entered)) return children;
  if (status === 'anonymous') return <Welcome destination={destination} />;
  return (
    <main className="grid min-h-dvh place-items-center">
      <LogoMark className="size-12" />
      <p role="status" className="sr-only">
        {t.account.working}
      </p>
    </main>
  );
}
