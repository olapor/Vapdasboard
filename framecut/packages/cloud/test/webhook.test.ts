import { createHmac, randomUUID } from 'node:crypto';
import { afterAll, beforeAll, beforeEach, describe, expect, it, vi } from 'vitest';
import { createStripeWebhook, planSchema, resolvePlan } from '../src';
import type { PaidPlanId, StripeSubscription, SubscriptionStatus } from '../src';
import { socket, TestDatabase } from './postgres/database';

const SECRET = 'secreto-de-prueba';
const NOW = Math.floor(Date.now() / 1000);
const DAY = 86_400;

describe.skipIf(!socket)('webhooks de Stripe sobre la base de datos', () => {
  let db: TestDatabase;
  let ana: string;
  let customer: string;
  const fetchSubscription = vi.fn<(id: string) => Promise<StripeSubscription>>();

  beforeAll(async () => {
    db = await TestDatabase.create();
  });
  afterAll(() => db.close());
  beforeEach(async () => {
    ana = await db.signUp();
    customer = `cus_${randomUUID()}`;
    await db.server.linkStripeCustomer(ana, customer);
    fetchSubscription.mockReset().mockRejectedValue(new Error('No había que consultar a Stripe'));
  });

  interface EventOptions {
    id?: string;
    type?: 'created' | 'updated' | 'deleted';
    at?: number;
    subscription?: string;
    price?: string;
    status?: string;
  }
  const subscriptionObject = (options: EventOptions) => ({
    id: options.subscription ?? 'sub_1',
    customer,
    status: (options.status ?? 'active') as SubscriptionStatus,
    cancel_at_period_end: false,
    items: {
      data: [{ price: { id: options.price ?? 'price_pro' }, current_period_end: NOW + 30 * DAY }],
    },
  });
  const deliver = (options: EventOptions, secret = SECRET) => {
    const body = JSON.stringify({
      id: options.id ?? `evt_${randomUUID()}`,
      type: `customer.subscription.${options.type ?? 'updated'}`,
      created: options.at ?? NOW,
      data: { object: subscriptionObject(options) },
    });
    const signature = createHmac('sha256', secret).update(`${NOW}.${body}`).digest('hex');
    return createStripeWebhook({
      config: {
        webhookSecret: SECRET,
        planByPrice: new Map<string, PaidPlanId>([
          ['price_creator', 'creator'],
          ['price_pro', 'pro'],
        ]),
      },
      database: db.server,
      fetchSubscription,
      now: () => new Date(NOW * 1000),
    })({ body: Buffer.from(body), signature: `t=${NOW},v1=${signature}` });
  };
  // Cada cuenta usa sus propios identificadores: la base de datos es la misma en todas las pruebas.
  const sub = (name: string) => `sub_${name}_${ana.slice(0, 8)}`;
  const plan = async () => (await db.server.usage(ana)).plan.id;

  it('concede el plan, y un evento falsificado no cambia nada', async () => {
    const subscription = sub('a');
    expect(await deliver({ subscription }, 'otro-secreto')).toEqual({
      status: 400,
      outcome: 'rejected',
    });
    expect(await plan()).toBe('free');
    expect(await deliver({ subscription })).toEqual({ status: 200, outcome: 'applied' });
    expect(await plan()).toBe('pro');
  });

  it('procesa una sola vez un evento repetido, también si llega varias veces a la vez', async () => {
    const event = { id: `evt_${randomUUID()}`, subscription: sub('a') };
    const responses = await Promise.all(Array.from({ length: 6 }, () => deliver(event)));
    const applied = responses.filter(({ outcome }) => outcome === 'applied');
    expect(applied).toHaveLength(1);
    expect(responses.filter(({ outcome }) => outcome === 'duplicate')).toHaveLength(5);
    expect(await db.count('stripe_events', 'event_id = $1', [event.id])).toBe(1);
  });

  it('un evento antiguo que llega tarde no pisa al nuevo', async () => {
    const subscription = sub('a');
    await deliver({ subscription, at: NOW, price: 'price_creator' });
    const late = await deliver({ subscription, at: NOW - 60, type: 'created', price: 'price_pro' });
    expect(late.outcome).toBe('stale');
    expect(await plan()).toBe('creator');
  });

  it('una baja es definitiva, aunque después llegue algo con fecha igual o posterior', async () => {
    const subscription = sub('a');
    await deliver({ subscription, type: 'deleted', status: 'canceled' });
    for (const at of [NOW, NOW + 5]) {
      expect((await deliver({ subscription, at })).outcome).toBe('stale');
    }
    expect(await plan()).toBe('free');
  });

  it('en el mismo segundo, crear va antes que cambiar', async () => {
    const subscription = sub('a');
    await deliver({ subscription, type: 'updated', status: 'active' });
    const late = await deliver({ subscription, type: 'created', status: 'incomplete' });
    expect(late.outcome).toBe('stale');
    expect(await plan()).toBe('pro');
  });

  it('dos cambios distintos en el mismo segundo se resuelven preguntando a Stripe', async () => {
    const subscription = sub('a');
    await deliver({ subscription, price: 'price_creator' });
    const id = `evt_${randomUUID()}`;
    await expect(deliver({ id, subscription, price: 'price_pro' })).rejects.toThrow('consultar');
    // Sin respuesta de Stripe el evento queda sin procesar, para que el reintento sirva.
    expect(await db.count('stripe_events', 'event_id = $1', [id])).toBe(0);
    expect(await plan()).toBe('creator');

    fetchSubscription.mockResolvedValue(subscriptionObject({ subscription, price: 'price_pro' }));
    expect((await deliver({ id, subscription, price: 'price_pro' })).outcome).toBe('applied');
    expect(await plan()).toBe('pro');
  });

  it('un pago fallido o una suscripción antigua no quitan la vigente', async () => {
    await deliver({ subscription: sub('buena') });
    await deliver({ subscription: sub('fallida'), status: 'incomplete', price: 'price_creator' });
    await deliver({ subscription: sub('vieja'), type: 'deleted', status: 'canceled' });
    expect(await plan()).toBe('pro');
  });

  it('un cliente desconocido falla para que se reintente, salvo que sea una baja', async () => {
    customer = `cus_${randomUUID()}`;
    await expect(deliver({ subscription: sub('x') })).rejects.toThrow('unknown_customer');
    const goodbye = await deliver({ subscription: sub('x'), type: 'deleted', status: 'canceled' });
    expect(goodbye).toEqual({ status: 200, outcome: 'ignored' });
  });

  it('una cuenta conserva su primer cliente de Stripe', async () => {
    expect(await db.server.linkStripeCustomer(ana, 'cus_segundo')).toBe(customer);
  });

  it('el plan calculado en TypeScript coincide con el que aplica la base de datos', async () => {
    const { rows } = await db.owner.query('select * from public.plans');
    const plans = rows.map((row) => planSchema.parse(row));
    expect(plans.every(({ provisional }) => provisional)).toBe(true);
    const statuses: SubscriptionStatus[] = [
      ...(['incomplete', 'incomplete_expired', 'trialing', 'active'] as const),
      ...(['past_due', 'canceled', 'unpaid', 'paused'] as const),
    ];
    await deliver({ subscription: sub('a') });
    for (const status of statuses) {
      for (const days of [10, -2, -4]) {
        const periodEnd = new Date((NOW + days * DAY) * 1000);
        await db.owner.query(
          'update public.subscriptions set status = $1, current_period_end = $2 where owner_id = $3',
          [status, periodEnd, ana],
        );
        const expected = resolvePlan(plans, [{ planId: 'pro', status, periodEnd }], new Date());
        expect(await plan(), `${status} ${days}`).toBe(expected.id);
      }
    }
  });
});
