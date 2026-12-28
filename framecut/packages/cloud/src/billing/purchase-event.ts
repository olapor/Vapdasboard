import { z } from 'zod';

const reference = z.union([z.string(), z.object({ id: z.string() }).transform(({ id }) => id)]);

const paidSchema = z.object({
  type: z.enum(['checkout.session.completed', 'checkout.session.async_payment_succeeded']),
  data: z.object({
    object: z.object({
      id: z.string().startsWith('cs_'),
      mode: z.literal('payment'),
      payment_status: z.literal('paid'),
      customer: reference,
      payment_intent: reference,
      amount_total: z.int().nonnegative(),
      currency: z.string().length(3),
      metadata: z.object({ framecut_product: z.string().min(1) }),
    }),
  }),
});

const refundSchema = z.object({
  type: z.literal('charge.refunded'),
  // `refunded` solo es cierto cuando se ha devuelto todo.
  data: z.object({ object: z.object({ refunded: z.literal(true), payment_intent: reference }) }),
});

export interface Purchase {
  sessionId: string;
  paymentIntentId: string;
  customerId: string;
  productId: string;
  amountCents: number;
  currency: string;
}

export type PurchaseChange =
  { kind: 'paid'; purchase: Purchase } | { kind: 'refunded'; paymentIntentId: string };

/** Compras de la tienda ya cobradas o devueltas. Cualquier otro aviso no interesa. */
export function readPurchaseEvent(payload: unknown): PurchaseChange | undefined {
  const refund = refundSchema.safeParse(payload).data;
  if (refund) return { kind: 'refunded', paymentIntentId: refund.data.object.payment_intent };
  const session = paidSchema.safeParse(payload).data?.data.object;
  if (!session) return undefined;
  return {
    kind: 'paid',
    purchase: {
      sessionId: session.id,
      paymentIntentId: session.payment_intent,
      customerId: session.customer,
      productId: session.metadata.framecut_product,
      amountCents: session.amount_total,
      currency: session.currency,
    },
  };
}
