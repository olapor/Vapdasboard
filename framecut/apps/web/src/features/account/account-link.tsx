'use client';

import { CircleUserRound } from 'lucide-react';
import { useMessages } from '@/i18n';
import { ButtonLink } from '@/ui/button';
import { useAccountSession } from './session-store';

/** Sin claves, o sin conexión, no aparece. */
export function AccountLink() {
  const t = useMessages();
  const session = useAccountSession();
  if (session.status === 'unknown') return null;
  const signedIn = session.status === 'signed-in';
  return (
    <ButtonLink
      href={signedIn ? '/cuenta' : '/entrar'}
      variant="secondary"
      prefetch={false}
      title={signedIn ? session.email : undefined}
    >
      <CircleUserRound className="size-4" aria-hidden="true" />
      <span className="max-[30rem]:sr-only">{signedIn ? t.account.open : t.account.signIn}</span>
    </ButtonLink>
  );
}
