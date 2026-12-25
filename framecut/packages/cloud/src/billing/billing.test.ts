import { createHmac } from 'node:crypto';
import { describe, expect, it } from 'vitest';
import type { PaidPlanId } from '../config';
import { readSubscriptionEvent, UnusableEventError } from './subscription-event';
import { verifyStripeSignature } from './webhook-signature';

const now = new Date('2026-01-01T00:00:00Z');
const t = now.getTime() / 1000;
const secret = 'secreto-de-prueba';
const body = '{"id":"evt_1","nombre":"ñ"}';
const sign = (time: number, text = body, key = secret) =>
  createHmac('sha256', key).update(`${time}.${text}`).digest('hex');
const verify = (header: string | null, text: string | Uint8Array = body) =>
  verifyStripeSignature({ body: text, header, secret, now });

describe('firma de los webhooks', () => {
  it('acepta la auténtica, con el cuerpo como texto o como bytes', () => {
    expect(verify(`t=${t},v1=${sign(t)}`)).toBe('valid');
    expect(verify(`t=${t},v1=${sign(t)}`, Buffer.from(body))).toBe('valid');
  });

  it('coincide con un valor calculado con OpenSSL', () => {
    // printf '1700000000.{}' | openssl dgst -sha256 -hmac clave
    const header =
      't=1700000000,v1=c4c4f57719294e53c5f906f3c8dec5240d8f93bc243d478d9c063d87890bd71e';
    const at = new Date(1_700_000_000_000);
    expect(verifyStripeSignature({ body: '{}', header, secret: 'clave', now: at })).toBe('valid');
  });

  it('acepta varias firmas y campos desconocidos: Stripe los envía al renovar el secreto', () => {
    const old = sign(t, body, 'secreto-anterior');
    expect(verify(`t=${t},v1=${old},v1=${sign(t)},v0=abc,payload=ff`)).toBe('valid');
  });

  it('rechaza cuerpo, hora o secreto cambiados', () => {
    expect(verify(`t=${t},v1=${sign(t)}`, `${body} `)).toBe('mismatch');
    expect(verify(`t=${t + 1},v1=${sign(t)}`)).toBe('mismatch');
    expect(verify(`t=${t},v1=${sign(t, body, 'otro')}`)).toBe('mismatch');
    expect(verify(`t=${t},v0=${sign(t)}`)).toBe('malformed');
  });

  it('rechaza una petición auténtica fuera de los cinco minutos', () => {
    expect(verify(`t=${t - 300},v1=${sign(t - 300)}`)).toBe('valid');
    expect(verify(`t=${t - 301},v1=${sign(t - 301)}`)).toBe('expired');
    expect(verify(`t=${t + 301},v1=${sign(t + 301)}`)).toBe('expired');
  });

  it.each([null, '', 't=,v1=', 'v1=abc', `t=${t}`, `t=${t},v1=zz`, `t=1e9,v1=aa`])(
    'no se rompe con la cabecera %j',
    (header) => {
      expect(verify(header)).not.toBe('valid');
    },
  );
});

describe('eventos de suscripción', () => {
  const plans = new Map<string, PaidPlanId>([['price_pro', 'pro']]);
  const subscription = {
    id: 'sub_1',
    customer: 'cus_1',
    status: 'active',
    cancel_at_period_end: false,
    current_period_end: 200,
    items: { data: [{ price: { id: 'price_pro' } }] },
  };
  const read = (object: unknown, type = 'customer.subscription.updated') =>
    readSubscriptionEvent({ id: 'evt_1', type, created: 100, data: { object } }, plans);

  it('lee el periodo de las versiones antigua y nueva de la API', () => {
    expect(read(subscription)?.periodEnd).toEqual(new Date(200_000));
    const items = { data: [{ price: { id: 'price_pro' }, current_period_end: 300 }] };
    const recent = { ...subscription, current_period_end: undefined, items };
    expect(read(recent)).toMatchObject({ planId: 'pro', periodEnd: new Date(300_000) });
  });

  it('ignora otros tipos de evento', () => {
    expect(read({}, 'invoice.paid')).toBeUndefined();
  });

  it('avisa de un precio sin plan en vez de elegir uno', () => {
    const items = { data: [{ price: { id: 'price_otro' } }] };
    expect(() => read({ ...subscription, items })).toThrow(UnusableEventError);
    expect(() => read({ ...subscription, status: 'inventado' })).toThrow(UnusableEventError);
    expect(() => readSubscriptionEvent(null, plans)).toThrow(UnusableEventError);
  });
});
