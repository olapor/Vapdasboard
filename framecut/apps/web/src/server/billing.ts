import 'server-only';
import { createStripeClient, planSchema } from '@framecut/cloud';
import type { PaidPlanId, Plan, StripePrice, SubscriptionState } from '@framecut/cloud';
import { z } from 'zod';
import { cloudConfig } from './cloud';
import { createAdminClient } from './supabase';
import { sessionClient } from './session';

export function stripeClient() {
  const { payments } = cloudConfig();
  return payments && createStripeClient({ config: payments, fetch });
}

/** Los límites que se aplican de verdad. Se leen con la clave de servidor: la página es pública. */
export async function readPlans(): Promise<Plan[]> {
  const { data, error } = await createAdminClient().from('plans').select('*').order('rank');
  if (error) throw new Error(`No se pudieron leer los planes (${error.code})`);
  return z.array(planSchema).parse(data);
}

const PRICE_LIFETIME_MS = 5 * 60 * 1000;
let known: { prices: Map<PaidPlanId, StripePrice[]>; until: number } | undefined;

/** Precios que ha puesto el propietario en Stripe. Ninguno está escrito en el código. */
export async function readPrices(): Promise<ReadonlyMap<PaidPlanId, StripePrice[]>> {
  if (known && Date.now() < known.until) return known.prices;
  const { billing } = cloudConfig();
  const stripe = stripeClient();
  const prices = new Map<PaidPlanId, StripePrice[]>();
  if (!billing || !stripe) return prices;
  try {
    const found = await Promise.all(
      [...billing.planByPrice].map(
        async ([id, plan]) => [plan, await stripe.readPrice(id)] as const,
      ),
    );
    for (const [plan, price] of found) {
      if (price.active) prices.set(plan, [...(prices.get(plan) ?? []), price]);
    }
    known = { prices, until: Date.now() + PRICE_LIFETIME_MS };
  } catch (error) {
    // Sin precio no se ofrece pagar.
    console.error('No se pudieron leer los precios', error);
  }
  return prices;
}

export async function readStripeCustomer(ownerId: string): Promise<string | undefined> {
  const { data, error } = await createAdminClient()
    .from('stripe_customers')
    .select('stripe_customer_id')
    .eq('owner_id', ownerId)
    .maybeSingle<{ stripe_customer_id: string }>();
  if (error) throw new Error(`No se pudo leer el cliente (${error.code})`);
  return data?.stripe_customer_id;
}

export interface LiveSubscription extends SubscriptionState {
  cancelAtPeriodEnd: boolean;
}

/** Suscripciones sin terminar de quien ha entrado, también las que tienen un cobro pendiente. */
export async function readLiveSubscriptions(): Promise<LiveSubscription[]> {
  const { data, error } = await (
    await sessionClient()
  )
    .from('subscriptions')
    .select('plan_id, status, current_period_end, cancel_at_period_end')
    .not('status', 'in', '(canceled,incomplete_expired)')
    .overrideTypes<
      {
        plan_id: LiveSubscription['planId'];
        status: LiveSubscription['status'];
        current_period_end: string;
        cancel_at_period_end: boolean;
      }[],
      { merge: false }
    >();
  if (error) throw new Error(`No se pudo leer la suscripción (${error.code})`);
  return data.map((row) => ({
    planId: row.plan_id,
    status: row.status,
    periodEnd: new Date(row.current_period_end),
    cancelAtPeriodEnd: row.cancel_at_period_end,
  }));
}
