import { z } from 'zod';
import type { StripeConfig } from '../config';
import { stripeSubscriptionSchema } from './subscription-event';
import type { StripeSubscription } from './subscription-event';

/** Fijada: la cuenta puede estar en otra versión, y cambiaría la forma de las respuestas. */
const API_VERSION = '2025-03-31.basil';
const TIMEOUT_MS = 20_000;

const priceSchema = z
  .object({
    id: z.string(),
    active: z.boolean(),
    currency: z.string().length(3),
    /** En la unidad mínima de la moneda. Nulo si el precio depende de tramos. */
    unit_amount: z.int().nullable(),
    recurring: z.object({
      interval: z.enum(['day', 'week', 'month', 'year']),
      interval_count: z.int(),
    }),
  })
  .transform(({ unit_amount: amount, ...price }) => ({ ...price, amount }));
export type StripePrice = z.infer<typeof priceSchema>;

const linkSchema = z.object({ url: z.url({ protocol: /^https?$/ }) }).transform(({ url }) => url);

export class StripeError extends Error {
  constructor(
    operation: string,
    readonly status: number,
    code: unknown,
  ) {
    // El mensaje de Stripe puede llevar datos del cliente; el código, no.
    super(
      `Stripe rechazó «${operation}» (${status}${typeof code === 'string' ? `, ${code}` : ''})`,
    );
    this.name = 'StripeError';
  }
}

export interface StripeClientDependencies {
  config: Pick<StripeConfig, 'secretKey' | 'apiUrl'>;
  fetch: typeof fetch;
}

/** Las pocas operaciones que se usan. El pago y los datos de la tarjeta ocurren en páginas de Stripe. */
export function createStripeClient({ config, fetch }: StripeClientDependencies) {
  async function send(
    operation: string,
    method: 'GET' | 'POST' | 'DELETE',
    path: string,
    { body, idempotencyKey }: { body?: Record<string, string>; idempotencyKey?: string } = {},
  ): Promise<unknown> {
    const response = await fetch(new URL(`/v1/${path}`, config.apiUrl), {
      method,
      headers: {
        authorization: `Bearer ${config.secretKey}`,
        'stripe-version': API_VERSION,
        ...(idempotencyKey && { 'idempotency-key': idempotencyKey }),
      },
      redirect: 'manual',
      signal: AbortSignal.timeout(TIMEOUT_MS),
      ...(body && { body: new URLSearchParams(body) }),
    });
    const reply: unknown = await response.json().catch(() => undefined);
    if (response.ok) return reply;
    const code = (reply as { error?: { code?: unknown } } | undefined)?.error?.code;
    throw new StripeError(operation, response.status, code);
  }

  return {
    /** Repetirlo para la misma cuenta, aunque sea a la vez, devuelve el mismo cliente. */
    async createCustomer(ownerId: string, email: string): Promise<string> {
      const customer = await send('crear cliente', 'POST', 'customers', {
        body: { email, 'metadata[framecut_user]': ownerId },
        idempotencyKey: `framecut-cliente-${ownerId}`,
      });
      return z.object({ id: z.string().startsWith('cus_') }).parse(customer).id;
    },

    /** Cancela también lo que tuviera a medias: una página de pago abierta deja de funcionar. */
    async deleteCustomer(customerId: string): Promise<void> {
      try {
        await send('borrar cliente', 'DELETE', `customers/${encodeURIComponent(customerId)}`);
      } catch (error) {
        // Ya estaba borrado, quizá por un intento anterior que se quedó a medias.
        if (!(error instanceof StripeError && error.status === 404)) throw error;
      }
    },

    async createCheckout(request: {
      customerId: string;
      priceId: string;
      successUrl: string;
      cancelUrl: string;
      locale: string;
    }): Promise<string> {
      return linkSchema.parse(
        await send('abrir pago', 'POST', 'checkout/sessions', {
          body: {
            mode: 'subscription',
            customer: request.customerId,
            'line_items[0][price]': request.priceId,
            'line_items[0][quantity]': '1',
            success_url: request.successUrl,
            cancel_url: request.cancelUrl,
            locale: request.locale,
          },
        }),
      );
    },

    /** Pago único de la tienda. El precio lo pone el servidor, nunca el navegador. */
    async createPurchaseCheckout(request: {
      customerId: string;
      productId: string;
      name: string;
      amountCents: number;
      currency: string;
      successUrl: string;
      cancelUrl: string;
      locale: string;
    }): Promise<string> {
      return linkSchema.parse(
        await send('abrir compra', 'POST', 'checkout/sessions', {
          body: {
            mode: 'payment',
            customer: request.customerId,
            'line_items[0][price_data][currency]': request.currency,
            'line_items[0][price_data][unit_amount]': String(request.amountCents),
            'line_items[0][price_data][product_data][name]': request.name,
            'line_items[0][quantity]': '1',
            'metadata[framecut_product]': request.productId,
            // Se comprueba en el servidor antes de abrir el pago; aquí queda constancia.
            'metadata[immediate_access_accepted]': 'yes',
            success_url: request.successUrl,
            cancel_url: request.cancelUrl,
            locale: request.locale,
          },
        }),
      );
    },

    /** Página de Stripe donde el cliente cambia de plan, de tarjeta o cancela. */
    async createPortal(customerId: string, returnUrl: string, locale: string): Promise<string> {
      return linkSchema.parse(
        await send('abrir portal', 'POST', 'billing_portal/sessions', {
          body: { customer: customerId, return_url: returnUrl, locale },
        }),
      );
    },

    async readPrice(priceId: string): Promise<StripePrice> {
      return priceSchema.parse(
        await send('leer precio', 'GET', `prices/${encodeURIComponent(priceId)}`),
      );
    },

    async fetchSubscription(id: string): Promise<StripeSubscription> {
      return stripeSubscriptionSchema.parse(
        await send('leer suscripción', 'GET', `subscriptions/${encodeURIComponent(id)}`),
      );
    },
  };
}

export type StripeClient = ReturnType<typeof createStripeClient>;
