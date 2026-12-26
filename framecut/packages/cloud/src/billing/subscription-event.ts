import { z } from 'zod';
import type { PaidPlanId } from '../config';

const HANDLED = [
  'customer.subscription.created',
  'customer.subscription.updated',
  'customer.subscription.deleted',
] as const;

export const subscriptionStatusSchema = z.enum([
  'incomplete',
  'incomplete_expired',
  'trialing',
  'active',
  'past_due',
  'canceled',
  'unpaid',
  'paused',
]);
export type SubscriptionStatus = z.infer<typeof subscriptionStatusSchema>;

const seconds = z.int().nonnegative();

/** Solo los campos que se usan. Stripe añade otros sin previo aviso. */
export const stripeSubscriptionSchema = z.object({
  id: z.string().startsWith('sub_'),
  customer: z.union([z.string(), z.object({ id: z.string() }).transform(({ id }) => id)]),
  status: subscriptionStatusSchema,
  cancel_at_period_end: z.boolean(),
  // Desde la versión 2025-03-31 de la API el periodo está en cada concepto, no en la suscripción.
  current_period_end: seconds.optional(),
  items: z.object({
    data: z
      .array(
        z.object({ price: z.object({ id: z.string() }), current_period_end: seconds.optional() }),
      )
      .min(1),
  }),
});
export type StripeSubscription = z.infer<typeof stripeSubscriptionSchema>;

const envelopeSchema = z.object({
  id: z.string().startsWith('evt_'),
  type: z.string(),
  created: seconds,
  data: z.object({ object: z.unknown() }),
});

export interface SubscriptionChange {
  eventId: string;
  eventType: (typeof HANDLED)[number];
  eventAt: Date;
  customerId: string;
  subscriptionId: string;
  planId: PaidPlanId;
  status: SubscriptionStatus;
  periodEnd: Date;
  cancelAtPeriodEnd: boolean;
}

/** El evento viene de Stripe, pero no se puede aplicar. Suele ser un error de configuración propio. */
export class UnusableEventError extends Error {
  override readonly name = 'UnusableEventError';
}

/** Convierte un evento ya autenticado. Devuelve `undefined` si es de un tipo que no interesa. */
export function readSubscriptionEvent(
  payload: unknown,
  planByPrice: ReadonlyMap<string, PaidPlanId>,
): SubscriptionChange | undefined {
  const event = envelopeSchema.safeParse(payload).data;
  if (!event) throw new UnusableEventError('El evento no tiene la forma esperada');
  const eventType = HANDLED.find((type) => type === event.type);
  if (!eventType) return undefined;
  const subscription = stripeSubscriptionSchema.safeParse(event.data.object).data;
  if (!subscription) {
    throw new UnusableEventError(`${event.id}: la suscripción no tiene la forma esperada`);
  }
  return {
    eventId: event.id,
    eventType,
    eventAt: new Date(event.created * 1000),
    ...describeSubscription(subscription, planByPrice),
  };
}

export function describeSubscription(
  subscription: StripeSubscription,
  planByPrice: ReadonlyMap<string, PaidPlanId>,
) {
  const items = subscription.items.data;
  const planId = items
    .map(({ price }) => planByPrice.get(price.id))
    .find((plan) => plan !== undefined);
  if (!planId) {
    const prices = items.map(({ price }) => price.id).join(', ');
    throw new UnusableEventError(`${subscription.id}: ningún plan tiene el precio ${prices}`);
  }
  const periodEnd = items[0]?.current_period_end ?? subscription.current_period_end;
  if (periodEnd === undefined) {
    throw new UnusableEventError(`${subscription.id}: falta el final del periodo`);
  }
  return {
    customerId: subscription.customer,
    subscriptionId: subscription.id,
    planId,
    status: subscription.status,
    periodEnd: new Date(periodEnd * 1000),
    cancelAtPeriodEnd: subscription.cancel_at_period_end,
  };
}
