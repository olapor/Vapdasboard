import type { Metadata } from 'next';
import { redirect } from 'next/navigation';
import { AccountShell } from '@/features/account/account-shell';
import { AccountsOff } from '@/features/account/accounts-off';
import { signOut } from '@/features/account/actions';
import { ChangePasswordForm } from '@/features/account/auth-forms';
import { Flash } from '@/features/account/flash';
import { SubmitButton } from '@/features/account/form-parts';
import { hasPassword } from '@/features/account/user';
import { getMessages } from '@/i18n/server';
import { cloudConfig } from '@/server/cloud';
import { currentUser } from '@/server/session';

export async function generateMetadata(): Promise<Metadata> {
  return { title: (await getMessages()).account.title };
}

export default async function AccountPage({ searchParams }: PageProps<'/cuenta'>) {
  if (!cloudConfig().accounts) return <AccountsOff />;
  const user = await currentUser();
  if (!user) redirect('/entrar?seguir=/cuenta');
  const t = await getMessages();
  return (
    <AccountShell title={t.account.title}>
      <Flash code={(await searchParams).aviso} />
      <p className="text-base break-words">{user.email}</p>
      {hasPassword(user) && (
        <section className="flex flex-col gap-4">
          <h2 className="text-lg font-semibold">{t.account.changePassword}</h2>
          <ChangePasswordForm />
        </section>
      )}
      <form action={signOut}>
        <SubmitButton variant="secondary">{t.account.signOut}</SubmitButton>
      </form>
    </AccountShell>
  );
}
