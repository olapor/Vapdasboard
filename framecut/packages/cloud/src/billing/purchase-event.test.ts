import { describe, expect, it } from 'vitest';
import { readPurchaseEvent } from './purchase-event';

const session = {
  id: 'cs_1',
  mode: 'payment',
  payment_status: 'paid',
  customer: 'cus_1',
  payment_intent: 'pi_1',
  amount_total: 699,
  currency: 'eur',
  metadata: { framecut_product: 'youtube' },
};
const event = (type: string, object: unknown) => ({ id: 'evt_1', type, data: { object } });

describe('compras de la tienda', () => {
  it('lee un pago completado', () => {
    expect(readPurchaseEvent(event('checkout.session.completed', session))).toEqual({
      kind: 'paid',
      purchase: {
        sessionId: 'cs_1',
        paymentIntentId: 'pi_1',
        customerId: 'cus_1',
        productId: 'youtube',
        amountCents: 699,
        currency: 'eur',
      },
    });
  });

  it('no entrega nada si no está cobrado, es una suscripción o no lleva producto', () => {
    for (const changes of [
      { payment_status: 'unpaid' },
      { mode: 'subscription' },
      { metadata: {} },
    ]) {
      const object = { ...session, ...changes };
      expect(readPurchaseEvent(event('checkout.session.completed', object))).toBeUndefined();
    }
  });

  it('retira la compra solo si se devuelve entera', () => {
    const charge = { refunded: true, payment_intent: { id: 'pi_1' } };
    expect(readPurchaseEvent(event('charge.refunded', charge))).toEqual({
      kind: 'refunded',
      paymentIntentId: 'pi_1',
    });
    const partial = { ...charge, refunded: false };
    expect(readPurchaseEvent(event('charge.refunded', partial))).toBeUndefined();
  });
});
