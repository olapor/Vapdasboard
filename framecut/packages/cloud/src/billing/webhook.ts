import type { StripeConfig } from '../config';
import type { CloudDatabase, EventOutcome } from '../database/cloud-database';
import { readPurchaseEvent } from './purchase-event';
import { describeSubscription, readSubscriptionEvent } from './subscription-event';
import type { StripeSubscription } from './subscription-event';
import { verifyStripeSignature } from './webhook-signature';

export interface StripeWebhookDependencies {
  config: Pick<StripeConfig, 'webhookSecret' | 'planByPrice'>;
  database: Pick<CloudDatabase, 'applySubscriptionChange' | 'recordPurchase' | 'refundPurchase'>;
  /** Consulta el estado actual a Stripe. Solo hace falta si dos eventos no se pueden ordenar. */
  fetchSubscription: (id: string) => Promise<StripeSubscription>;
  now: () => Date;
}

export interface WebhookResponse {
  /** Con un estado distinto de 2xx, Stripe repite el envío durante tres días. */
  status: 200 | 400;
  outcome: EventOutcome | 'unhandled' | 'rejected';
}

/**
 * Procesa una petición de Stripe. Lanza un error si el evento es auténtico pero no se ha podido
 * guardar: la ruta debe responder 500 para que Stripe lo reintente.
 */
export function createStripeWebhook(dependencies: StripeWebhookDependencies) {
  const { config, database, fetchSubscription, now } = dependencies;
  return async (request: {
    body: Uint8Array;
    signature: string | null;
  }): Promise<WebhookResponse> => {
    const verdict = verifyStripeSignature({
      body: request.body,
      header: request.signature,
      secret: config.webhookSecret,
      now: now(),
    });
    if (verdict !== 'valid') return { status: 400, outcome: 'rejected' };

    const payload: unknown = JSON.parse(new TextDecoder().decode(request.body));
    const purchase = readPurchaseEvent(payload);
    if (purchase) {
      const applied =
        purchase.kind === 'paid'
          ? await database.recordPurchase(purchase.purchase)
          : await database.refundPurchase(purchase.paymentIntentId);
      return { status: 200, outcome: applied ? 'applied' : 'duplicate' };
    }
    const change = readSubscriptionEvent(payload, config.planByPrice);
    if (!change) return { status: 200, outcome: 'unhandled' };

    const outcome = await database.applySubscriptionChange(change);
    if (outcome !== 'ambiguous') return { status: 200, outcome };
    const current = await fetchSubscription(change.subscriptionId);
    const settled = { ...change, ...describeSubscription(current, config.planByPrice) };
    return { status: 200, outcome: await database.applySubscriptionChange(settled, true) };
  };
}
