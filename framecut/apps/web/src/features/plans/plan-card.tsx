import type { Plan, StripePrice } from '@framecut/cloud';
import { SubmitButton } from '@/features/account/form-parts';
import { formatHours } from '@/features/account/format-hours';
import { formatBytes } from '@/features/editor/media/format';
import { getLocale, getMessages } from '@/i18n/server';
import { ButtonLink } from '@/ui/button';
import { RequestButton } from '@/features/orders/request-button';
import { PLAN_CENTS } from '@/features/orders/items';
import { startCheckout } from './actions';

interface PlanCardProps {
  plan: Plan;
  prices: readonly StripePrice[];
  current: boolean;
  /** Con el cobro apagado, el plan se pide en vez de pagarse. */
  order: 'open' | 'pending' | undefined;
  /** Qué se puede hacer: elegirlo, entrar para elegirlo, o nada. */
  action: 'choose' | 'sign-in' | 'none';
}

function formatPrice({ amount, currency }: StripePrice, locale: string): string {
  const format = new Intl.NumberFormat(locale, { style: 'currency', currency });
  // Stripe cuenta en la unidad mínima, y no todas las monedas tienen céntimos.
  const digits = format.resolvedOptions().maximumFractionDigits ?? 2;
  return format.format((amount ?? 0) / 10 ** digits);
}

export async function PlanCard({ plan, prices, current, order, action }: PlanCardProps) {
  const messages = await getMessages();
  const t = messages.plans;
  const locale = await getLocale();
  const number = new Intl.NumberFormat(locale);
  const name = messages.account.planNames[plan.id];
  const limits = [
    [t.projects, number.format(plan.maxProjects)],
    [t.storage, formatBytes(plan.storageBytes, locale)],
    [t.fileSize, formatBytes(plan.maxFileBytes, locale)],
    [t.mediaLength, formatHours(plan.maxMediaSeconds, locale)],
  ];
  const cents = order && plan.id !== 'free' ? PLAN_CENTS[plan.id] : undefined;
  if (plan.aiRequestsPerMonth > 0) limits.push([t.ai, number.format(plan.aiRequestsPerMonth)]);
  const sellable = prices.filter((price) => price.amount !== null);
  return (
    <li className="flex flex-col gap-4 rounded-box bg-panel p-5">
      <div className="flex items-baseline justify-between gap-2">
        <h2 className="font-wide text-lg font-semibold">{name}</h2>
        {current && <p className="text-edge">{t.current}</p>}
      </div>
      {plan.id === 'free' && <p className="text-xl font-semibold">{t.free}</p>}
      {plan.id !== 'free' && sellable.length === 0 && cents === undefined && (
        <p className="text-muted">{t.pricePending}</p>
      )}
      {cents !== undefined && (
        <>
          <p className="text-xl font-semibold">
            {t.per.month(
              new Intl.NumberFormat(locale, { style: 'currency', currency: 'eur' }).format(
                cents / 100,
              ),
              1,
            )}
          </p>
          {action === 'choose' && (
            <RequestButton
              item={`plan:${plan.id}`}
              label={t.choose(name)}
              pending={order === 'pending'}
            />
          )}
        </>
      )}
      {sellable.map((price) => {
        const amount = t.per[price.recurring.interval](
          formatPrice(price, locale),
          price.recurring.interval_count,
        );
        return (
          <div key={price.id} className="flex flex-col gap-2">
            <p className="text-xl font-semibold">{amount}</p>
            {action === 'choose' && (
              <form action={startCheckout}>
                <input type="hidden" name="price" value={price.id} />
                <SubmitButton aria-label={t.chooseAt(name, amount)}>{t.choose(name)}</SubmitButton>
              </form>
            )}
          </div>
        );
      })}
      {action === 'sign-in' && (sellable.length > 0 || cents !== undefined) && (
        <ButtonLink href="/entrar?seguir=/planes" className="self-start">
          {t.signInToChoose}
        </ButtonLink>
      )}
      <dl className="flex flex-col gap-2 border-t border-line pt-4">
        {limits.map(([label, value]) => (
          <div key={label} className="flex justify-between gap-4">
            <dt className="text-muted">{label}</dt>
            <dd className="text-right font-medium tabular-nums">{value}</dd>
          </div>
        ))}
      </dl>
    </li>
  );
}
