import type { Metadata } from 'next';
import { redirect } from 'next/navigation';
import { AccountShell } from '@/features/account/account-shell';
import { AccountsOff } from '@/features/account/accounts-off';
import { SignUpForm } from '@/features/account/auth-forms';
import { signInMethods } from '@/features/account/providers';
import { getMessages } from '@/i18n/server';
import { cloudConfig } from '@/server/cloud';
import { safeDestination } from '@/server/safe-destination';
import { currentUser } from '@/server/session';

export async function generateMetadata(): Promise<Metadata> {
  return { title: (await getMessages()).account.signUp };
}

export default async function SignUpPage({ searchParams }: PageProps<'/registro'>) {
  if (!cloudConfig().accounts) return <AccountsOff />;
  if (await currentUser()) redirect('/cuenta');
  const destination = safeDestination((await searchParams).seguir);
  const t = await getMessages();
  return (
    <AccountShell title={t.account.signUpTitle}>
      <SignUpForm destination={destination} google={(await signInMethods()).google} />
    </AccountShell>
  );
}
