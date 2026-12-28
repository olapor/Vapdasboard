import { createHmac, randomUUID } from 'node:crypto';
import { createServer } from 'node:http';
import type { IncomingMessage, ServerResponse } from 'node:http';
import type { AddressInfo } from 'node:net';

export interface DoubleOptions {
  secretKey: string;
  webhookSecret: string;
  webhookUrl?: string;
  prices: Record<string, { amount: number; interval: 'month' | 'year' }>;
}

interface Subscription {
  id: string;
  customer: string;
  status: string;
  cancel_at_period_end: boolean;
  items: { data: { price: { id: string }; current_period_end: number }[] };
}

/**
 * Sustituto de Stripe para las pruebas. No es Stripe: imita las operaciones que se usan con sus mismos
 * parámetros, exige la clave y firma los avisos con el esquema publicado, en código propio. Su «página de
 * pago» paga en cuanto se abre.
 */
export async function startStripeDouble(options: DoubleOptions) {
  const customers = new Map<string, { email: string; owner: string }>();
  const subscriptions = new Map<string, Subscription>();
  const checkouts = new Map<string, URLSearchParams>();
  const idempotent = new Map<string, string>();
  const server = createServer((request, response) => {
    void readBody(request)
      .then((body) => handle(request, body, response))
      .catch(() => response.writeHead(500).end());
  });
  await new Promise<void>((done) => server.listen(0, '127.0.0.1', done));
  const url = `http://127.0.0.1:${(server.address() as AddressInfo).port}`;

  async function handle(request: IncomingMessage, body: string, response: ServerResponse) {
    const json = (status: number, value: unknown) => {
      response.writeHead(status, { 'content-type': 'application/json' }).end(JSON.stringify(value));
    };
    const path = new URL(request.url ?? '', url).pathname;
    const paying = /^\/pago\/(\w+)$/.exec(path)?.[1];
    if (paying) {
      const checkout = checkouts.get(paying);
      if (!checkout || !customers.has(checkout.get('customer') ?? '')) return json(404, {});
      checkouts.delete(paying);
      await pay(checkout);
      return void response.writeHead(303, { location: checkout.get('success_url') ?? '' }).end();
    }
    if (path === '/portal') return void response.end('Portal de pruebas');
    if (request.headers.authorization !== `Bearer ${options.secretKey}`) {
      return json(401, { error: { code: 'unauthorized' } });
    }
    const form = new URLSearchParams(body);
    const [, resource = '', id = ''] =
      /^\/v1\/(.+?)(?:\/((?:cus|price|sub)_\w+))?$/.exec(path) ?? [];
    const missing = () => json(404, { error: { code: 'resource_missing' } });
    const customer = form.get('customer') ?? '';
    switch (`${request.method} ${resource}`) {
      case 'POST customers': {
        const key = String(request.headers['idempotency-key']);
        const created = idempotent.get(key) ?? `cus_${randomUUID().replaceAll('-', '')}`;
        idempotent.set(key, created);
        customers.set(created, {
          email: form.get('email') ?? '',
          owner: form.get('metadata[framecut_user]') ?? '',
        });
        return json(200, { id: created });
      }
      case 'DELETE customers':
        return customers.delete(id) ? json(200, { id, deleted: true }) : missing();
      case 'POST checkout/sessions': {
        const price = form.get('line_items[0][price_data][unit_amount]');
        if (form.get('mode') === 'payment' && price && customers.has(customer)) {
          const session = randomUUID().replaceAll('-', '');
          checkouts.set(session, form);
          return json(200, { url: `${url}/pago/${session}` });
        }
        if (!customers.has(customer) || !options.prices[form.get('line_items[0][price]') ?? '']) {
          return missing();
        }
        if (form.get('mode') !== 'subscription') return json(400, { error: { code: 'mode' } });
        const session = randomUUID().replaceAll('-', '');
        checkouts.set(session, form);
        return json(200, { url: `${url}/pago/${session}` });
      }
      case 'POST billing_portal/sessions':
        return customers.has(customer) ? json(200, { url: `${url}/portal` }) : missing();
      case 'GET prices': {
        const price = options.prices[id];
        if (!price) return missing();
        return json(200, {
          id,
          active: true,
          currency: 'eur',
          unit_amount: price.amount,
          recurring: { interval: price.interval, interval_count: 1 },
        });
      }
      case 'GET subscriptions': {
        const subscription = subscriptions.get(id);
        return subscription ? json(200, subscription) : missing();
      }
      default:
        return missing();
    }
  }

  async function pay(checkout: URLSearchParams) {
    if (checkout.get('mode') === 'payment') {
      const id = randomUUID().replaceAll('-', '');
      await notify('checkout.session.completed', {
        id: `cs_${id}`,
        mode: 'payment',
        payment_status: 'paid',
        customer: checkout.get('customer'),
        payment_intent: `pi_${id}`,
        amount_total: Number(checkout.get('line_items[0][price_data][unit_amount]')),
        currency: checkout.get('line_items[0][price_data][currency]'),
        metadata: { framecut_product: checkout.get('metadata[framecut_product]') },
      });
      return;
    }
    const subscription: Subscription = {
      id: `sub_${randomUUID().replaceAll('-', '')}`,
      customer: checkout.get('customer') ?? '',
      status: 'active',
      cancel_at_period_end: false,
      items: {
        data: [
          {
            price: { id: checkout.get('line_items[0][price]') ?? '' },
            current_period_end: Math.floor(Date.now() / 1000) + 30 * 86_400,
          },
        ],
      },
    };
    subscriptions.set(subscription.id, subscription);
    await notify('customer.subscription.created', subscription);
  }

  async function notify(type: string, object: unknown) {
    if (!options.webhookUrl) return;
    const created = Math.floor(Date.now() / 1000);
    const body = JSON.stringify({
      id: `evt_${randomUUID().replaceAll('-', '')}`,
      type,
      created,
      data: { object },
    });
    const signature = createHmac('sha256', options.webhookSecret)
      .update(`${created}.${body}`)
      .digest('hex');
    await fetch(options.webhookUrl, {
      method: 'POST',
      headers: { 'stripe-signature': `t=${created},v1=${signature}` },
      body,
    });
  }

  return { url, customers, close: () => server.close() };
}

async function readBody(request: IncomingMessage): Promise<string> {
  let body = '';
  for await (const chunk of request) body += String(chunk);
  return body;
}
