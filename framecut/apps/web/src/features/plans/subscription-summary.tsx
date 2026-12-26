import { SubmitButton } from '@/features/account/form-parts';
import { getLocale, getMessages } from '@/i18n/server';
import { readLiveSubscriptions, readStripeCustomer } from '@/server/billing';
import { cloudConfig } from '@/server/cloud';
import { currentUser } from '@/server/session';
import { ButtonLink } from '@/ui/button';
import { openPortal } from './actions';

export async function SubscriptionSummary() {
  const user = await currentUser();
  if (!user) return null;
  const billing = cloudConfig().billing !== undefined;
  const [messages, locale, subscriptions, customer] = await Promise.all([
    getMessages(),
    getLocale(),
    readLiveSubscriptions(),
    billing ? readStripeCustomer(user.id) : undefined,
  ]);
  const t = messages.plans;
  const date = new Intl.DateTimeFormat(locale, { dateStyle: 'long' });
  return (
    <>
      {subscriptions.map(({ planId, status, periodEnd, cancelAtPeriodEnd }) => (
        <p key={`${planId}-${periodEnd.getTime()}`}>
          <strong>{messages.account.planNames[planId]}</strong>.{' '}
          {status === 'active' || status === 'trialing'
            ? (cancelAtPeriodEnd ? t.ends : t.renews)(date.format(periodEnd))
            : t.paymentProblem}
        </p>
      ))}
      <div className="flex flex-wrap gap-2">
        <ButtonLink href="/planes" variant="secondary">
          {t.open}
        </ButtonLink>
        {customer && (
          <form action={openPortal}>
            <SubmitButton variant="secondary">{t.manage}</SubmitButton>
          </form>
        )}
      </div>
    </>
  );
}
