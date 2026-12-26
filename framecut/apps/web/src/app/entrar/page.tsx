import type { Metadata } from 'next';
import { redirect } from 'next/navigation';
import { AccountShell } from '@/features/account/account-shell';
import { AccountsOff } from '@/features/account/accounts-off';
import { SignInForm } from '@/features/account/auth-forms';
import { Flash } from '@/features/account/flash';
import { isGoogleEnabled } from '@/features/account/providers';
import { getMessages } from '@/i18n/server';
import { cloudConfig } from '@/server/cloud';
import { safeDestination } from '@/server/safe-destination';
import { currentUser } from '@/server/session';

export async function generateMetadata(): Promise<Metadata> {
  return { title: (await getMessages()).account.signIn };
}

export default async function SignInPage({ searchParams }: PageProps<'/entrar'>) {
  if (!cloudConfig().accounts) return <AccountsOff />;
  const { seguir, aviso } = await searchParams;
  const destination = safeDestination(seguir);
  if (await currentUser()) redirect(destination === '/' ? '/cuenta' : destination);
  const t = await getMessages();
  return (
    <AccountShell title={t.account.signInTitle}>
      <Flash code={aviso} />
      <SignInForm destination={destination} google={await isGoogleEnabled()} />
    </AccountShell>
  );
}
