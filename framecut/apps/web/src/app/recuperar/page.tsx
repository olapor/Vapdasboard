import type { Metadata } from 'next';
import { AccountShell } from '@/features/account/account-shell';
import { AccountsOff } from '@/features/account/accounts-off';
import { RecoveryForm } from '@/features/account/auth-forms';
import { Flash } from '@/features/account/flash';
import { getMessages } from '@/i18n/server';
import { cloudConfig } from '@/server/cloud';

export async function generateMetadata(): Promise<Metadata> {
  return { title: (await getMessages()).account.recoverTitle };
}

export default async function RecoveryPage({ searchParams }: PageProps<'/recuperar'>) {
  if (!cloudConfig().accounts) return <AccountsOff />;
  const t = await getMessages();
  return (
    <AccountShell title={t.account.recoverTitle}>
      <Flash code={(await searchParams).aviso} />
      <RecoveryForm />
    </AccountShell>
  );
}
