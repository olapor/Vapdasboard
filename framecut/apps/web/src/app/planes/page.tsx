import type { Metadata } from 'next';
import { AccountShell } from '@/features/account/account-shell';
import { AccountsOff } from '@/features/account/accounts-off';
import { Flash } from '@/features/account/flash';
import { readUsage } from '@/features/account/usage';
import { PlanCard } from '@/features/plans/plan-card';
import { getMessages } from '@/i18n/server';
import { readLiveSubscriptions, readPlans, readPrices } from '@/server/billing';
import { cloudConfig } from '@/server/cloud';
import { readPendingOrders } from '@/server/orders';
import { currentUser } from '@/server/session';

export async function generateMetadata(): Promise<Metadata> {
  return { title: (await getMessages()).plans.title };
}

export default async function PlansPage({ searchParams }: PageProps<'/planes'>) {
  if (!cloudConfig().accounts) return <AccountsOff />;
  const [t, plans, prices, user] = await Promise.all([
    getMessages(),
    readPlans(),
    readPrices(),
    currentUser(),
  ]);
  const [account, subscriptions, pending] = user
    ? await Promise.all([readUsage(), readLiveSubscriptions(), readPendingOrders()])
    : [undefined, [], new Set<string>()];
  const billing = cloudConfig().billing !== undefined;
  return (
    <AccountShell title={t.plans.title} wide>
      <Flash code={(await searchParams).aviso} />
      <p className="max-w-prose text-base text-muted">{t.plans.intro}</p>
      {subscriptions.length > 0 && <p>{t.plans.changeInAccount}</p>}
      <ul className="grid gap-4 sm:grid-cols-2 lg:grid-cols-4">
        {plans.map((plan) => (
          <PlanCard
            key={plan.id}
            plan={plan}
            prices={plan.id === 'free' ? [] : (prices.get(plan.id) ?? [])}
            current={plan.id === account?.plan.id}
            order={billing ? undefined : pending.has(`plan:${plan.id}`) ? 'pending' : 'open'}
            action={!user ? 'sign-in' : subscriptions.length === 0 ? 'choose' : 'none'}
          />
        ))}
      </ul>
      {!cloudConfig().storage && <p className="max-w-prose text-muted">{t.plans.cloudOff}</p>}
      <p className="max-w-prose text-muted">{t.plans.localIsFree}</p>
    </AccountShell>
  );
}
