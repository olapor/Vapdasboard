import type { Metadata } from 'next';
import { AccountShell } from '@/features/account/account-shell';
import { AccountsOff } from '@/features/account/accounts-off';
import { RecoveryLinkForm } from '@/features/account/recovery-link';
import { getMessages } from '@/i18n/server';
import { cloudConfig } from '@/server/cloud';

export async function generateMetadata(): Promise<Metadata> {
  return { title: (await getMessages()).account.newPasswordTitle, referrer: 'no-referrer' };
}

/** Enlace que manda el propietario. Pide un toque: abrirlo solo para verlo, como hace WhatsApp, lo gastaría. */
export default async function RecoveryLinkPage() {
  if (!cloudConfig().accounts) return <AccountsOff />;
  const t = await getMessages();
  return (
    <AccountShell title={t.account.newPasswordTitle}>
      <RecoveryLinkForm />
    </AccountShell>
  );
}
