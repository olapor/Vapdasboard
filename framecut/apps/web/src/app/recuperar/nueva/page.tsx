import type { Metadata } from 'next';
import { redirect } from 'next/navigation';
import { AccountShell } from '@/features/account/account-shell';
import { AccountsOff } from '@/features/account/accounts-off';
import { RecoveredPasswordForm } from '@/features/account/auth-forms';
import { isRecentRecovery } from '@/features/account/recovery';
import { getMessages } from '@/i18n/server';
import { cloudConfig } from '@/server/cloud';

export async function generateMetadata(): Promise<Metadata> {
  return { title: (await getMessages()).account.newPasswordTitle };
}

export default async function NewPasswordPage() {
  if (!cloudConfig().accounts) return <AccountsOff />;
  if (!(await isRecentRecovery())) redirect('/recuperar?aviso=caducado');
  const t = await getMessages();
  return (
    <AccountShell title={t.account.newPasswordTitle}>
      <RecoveredPasswordForm />
    </AccountShell>
  );
}
