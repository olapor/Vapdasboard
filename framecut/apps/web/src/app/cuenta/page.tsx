import type { Metadata } from 'next';
import type { ReactNode } from 'react';
import { redirect } from 'next/navigation';
import { DeleteAccount, NameForm } from '@/features/account/account-forms';
import { AccountShell } from '@/features/account/account-shell';
import { AccountsOff } from '@/features/account/accounts-off';
import { signOut } from '@/features/account/actions';
import { ChangePasswordForm } from '@/features/account/auth-forms';
import { Flash } from '@/features/account/flash';
import { SubmitButton } from '@/features/account/form-parts';
import { PasskeySettings } from '@/features/account/passkey-settings';
import { signInMethods } from '@/features/account/providers';
import { readUsage, UsageSection } from '@/features/account/usage';
import { hasPassword } from '@/features/account/user';
import { SubscriptionSummary } from '@/features/plans/subscription-summary';
import { getMessages } from '@/i18n/server';
import { ButtonLink } from '@/ui/button';
import { isAdmin } from '@/server/admin';
import { cloudConfig } from '@/server/cloud';
import { currentUser, sessionClient } from '@/server/session';

export async function generateMetadata(): Promise<Metadata> {
  return { title: (await getMessages()).account.title };
}

async function readName(userId: string): Promise<string> {
  const { data, error } = await (
    await sessionClient()
  )
    .from('profiles')
    .select('display_name')
    .eq('user_id', userId)
    .single<{ display_name: string | null }>();
  if (error) throw new Error(`No se pudo leer el perfil (${error.code})`);
  return data.display_name ?? '';
}

function Section({ title, children }: { title: string; children: ReactNode }) {
  return (
    <section className="flex flex-col gap-4 rounded-box bg-panel p-5">
      <h2 className="font-wide text-lg font-semibold">{title}</h2>
      {children}
    </section>
  );
}

export default async function AccountPage({ searchParams }: PageProps<'/cuenta'>) {
  const { accounts, storage } = cloudConfig();
  if (!accounts) return <AccountsOff />;
  const user = await currentUser();
  if (!user) redirect('/entrar?seguir=/cuenta');
  const [t, name, account, { passkeys }, admin] = await Promise.all([
    getMessages(),
    readName(user.id),
    readUsage(),
    signInMethods(),
    isAdmin(user.id),
  ]);
  const password = hasPassword(user);
  const email = user.email ?? '';
  return (
    <AccountShell title={t.account.title} wide>
      <Flash code={(await searchParams).aviso} />
      {admin && (
        <ButtonLink href="/panel" className="h-12 self-start text-base">
          Panel de control
        </ButtonLink>
      )}
      <div className="grid items-start gap-4 md:grid-cols-2">
        <Section title={t.account.profile}>
          <dl>
            <dt className="mb-1.5 font-medium">{t.account.email}</dt>
            <dd className="text-base break-words">{email}</dd>
          </dl>
          <NameForm name={name} />
          <form action={signOut}>
            <SubmitButton variant="secondary">{t.account.signOut}</SubmitButton>
          </form>
        </Section>
        <Section title={`${t.account.plan}: ${t.account.planNames[account.plan.id]}`}>
          <SubscriptionSummary />
          {storage && <UsageSection {...account} />}
        </Section>
        {!storage && (
          <Section title={t.account.projects}>
            <p className="text-muted">{t.account.projectsOnDevice}</p>
          </Section>
        )}
        <Section title={t.account.security}>
          {passkeys && <PasskeySettings />}
          {password ? <ChangePasswordForm /> : <p>{t.account.googleOnly}</p>}
        </Section>
        <Section title={t.account.deleteTitle}>
          <p className="text-muted">{t.account.deleteBody}</p>
          <DeleteAccount email={email} password={password} />
        </Section>
      </div>
    </AccountShell>
  );
}
