import { afterAll, beforeAll, describe, expect, it } from 'vitest';
import { startStripeDouble } from '../../test/stripe-double';
import { createStripeClient } from './stripe-client';

let stripe: Awaited<ReturnType<typeof startStripeDouble>>;
const secretKey = 'sk_test_pruebas';
const client = (key = secretKey) =>
  createStripeClient({ config: { secretKey: key, apiUrl: stripe.url }, fetch });

beforeAll(async () => {
  stripe = await startStripeDouble({
    secretKey,
    webhookSecret: 'whsec_x',
    prices: { price_mes: { amount: 1234, interval: 'month' } },
  });
});
afterAll(() => stripe.close());

describe('cliente de Stripe', () => {
  it('crea un solo cliente por cuenta aunque se pida dos veces a la vez', async () => {
    const ids = await Promise.all([
      client().createCustomer('cuenta-1', 'a@pruebas.example'),
      client().createCustomer('cuenta-1', 'a@pruebas.example'),
    ]);
    expect(new Set(ids).size).toBe(1);
    expect(stripe.customers.get(ids[0])).toEqual({ email: 'a@pruebas.example', owner: 'cuenta-1' });
  });

  it('abre el pago y el portal, y nada de un cliente borrado', async () => {
    const customerId = await client().createCustomer('cuenta-2', 'b@pruebas.example');
    const checkout = (id: string) =>
      client().createCheckout({
        customerId: id,
        priceId: 'price_mes',
        successUrl: 'https://framecut.example/cuenta',
        cancelUrl: 'https://framecut.example/planes',
        locale: 'es',
      });
    expect(await checkout(customerId)).toContain('/pago/');
    expect(await client().createPortal(customerId, 'https://framecut.example/', 'es')).toContain(
      '/portal',
    );
    await client().deleteCustomer(customerId);
    await client().deleteCustomer(customerId);
    await expect(checkout(customerId)).rejects.toThrow('resource_missing');
  });

  it('lee el precio tal como está en Stripe', async () => {
    expect(await client().readPrice('price_mes')).toMatchObject({
      amount: 1234,
      currency: 'eur',
      recurring: { interval: 'month', interval_count: 1 },
    });
  });

  it('un rechazo no lleva la clave ni datos del cliente', async () => {
    const failure = client('sk_test_otra').createCustomer('cuenta-3', 'c@pruebas.example');
    await expect(failure).rejects.toThrow(/crear cliente.*401/);
    await expect(failure).rejects.not.toThrow(/sk_test|c@pruebas/);
  });
});
