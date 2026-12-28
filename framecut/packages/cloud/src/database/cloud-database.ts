import { z } from 'zod';
import type { Purchase } from '../billing/purchase-event';
import type { SubscriptionChange } from '../billing/subscription-event';
import type { RejectionReason, VerifiedMedia } from '../media/validate';
import { planIdSchema, planSchema } from '../plans/entitlements';
import type { Plan, Usage } from '../plans/entitlements';
import type { CallFunction } from './rpc';

const assetSchema = z.object({
  status: z.enum(['reserved', 'uploading', 'processing', 'ready', 'rejected']),
  name: z.string(),
  bytes: z.int(),
  key: z.string(),
  uploadId: z.string().nullable(),
  contentType: z.string().nullable(),
});
export type StoredAsset = z.infer<typeof assetSchema>;

const validationTaskSchema = z.object({
  ownerId: z.string(),
  assetId: z.string(),
  attempt: z.int(),
  key: z.string(),
  bytes: z.int(),
  maxMediaSeconds: z.int(),
});
export type ValidationTask = z.infer<typeof validationTaskSchema>;

const deletionSchema = z.object({ key: z.string(), uploadId: z.string().nullable() });
export type StorageDeletion = z.infer<typeof deletionSchema>;

const aiStatusSchema = z.object({
  used: z.int(),
  /** Cero si el plan no incluye las funciones con IA. */
  limit: z.int(),
  plans: z.array(z.object({ id: planIdSchema, limit: z.int() })).nullable(),
});
export type AiStatus = z.infer<typeof aiStatusSchema>;

const aiReservationSchema = z.object({ id: z.string(), used: z.int(), limit: z.int() });
export type AiReservation = z.infer<typeof aiReservationSchema>;

const outcomeSchema = z.enum(['applied', 'duplicate', 'stale', 'ignored', 'ambiguous']);
export type EventOutcome = z.infer<typeof outcomeSchema>;

/** Lo que devuelven `my_usage`, para el propio usuario, y `account_usage`, para el servidor. */
export const accountUsageSchema = z
  .object({
    plan: planSchema,
    storageBytes: z.int(),
    renderSeconds: z.int(),
    projects: z.int(),
  })
  .transform(({ plan, ...usage }) => ({ plan, usage }));
export type AccountUsage = { plan: Plan; usage: Usage };

export interface UploadReservation {
  ownerId: string;
  projectId: string;
  assetId: string;
  name: string;
  bytes: number;
  key: string;
}

type AssetId = [ownerId: string, assetId: string];

/**
 * Operaciones de servidor. `ownerId` tiene que venir de la sesión comprobada, nunca del cuerpo de la
 * petición: estas funciones se saltan RLS.
 */
export function createCloudDatabase(call: CallFunction) {
  const asset = async (name: string, args: Record<string, unknown>) =>
    assetSchema.nullable().parse(await call(name, args)) ?? undefined;
  const flag = async (name: string, args: Record<string, unknown>) =>
    z.boolean().parse(await call(name, args));
  const count = async (name: string, args: Record<string, unknown> = {}) =>
    z.int().parse(await call(name, args));

  return {
    async usage(ownerId: string): Promise<AccountUsage> {
      return accountUsageSchema.parse(await call('account_usage', { p_owner: ownerId }));
    },

    async reserveUpload(request: UploadReservation): Promise<StoredAsset> {
      return assetSchema.parse(
        await call('reserve_upload', {
          p_owner: request.ownerId,
          p_project: request.projectId,
          p_asset: request.assetId,
          p_name: request.name,
          p_bytes: request.bytes,
          p_r2_key: request.key,
        }),
      );
    },
    readAsset: (...[owner, id]: AssetId) => asset('read_asset', { p_owner: owner, p_asset: id }),
    startUpload: (...[owner, id, uploadId]: [...AssetId, uploadId: string]) =>
      asset('start_upload', { p_owner: owner, p_asset: id, p_upload_id: uploadId }),
    finishUpload: (...[owner, id]: AssetId) =>
      asset('finish_upload', { p_owner: owner, p_asset: id }),
    /** `false` si no había ninguna subida abierta. */
    cancelUpload: (...[owner, id]: AssetId) =>
      flag('cancel_upload', { p_owner: owner, p_asset: id }),
    /** Libera el espacio de las subidas abandonadas y devuelve cuántas eran. */
    expireUploads: () => count('expire_uploads'),

    async claimValidation(leaseSeconds: number): Promise<ValidationTask | undefined> {
      const task = await call('claim_validation', { p_lease_seconds: leaseSeconds });
      return validationTaskSchema.nullable().parse(task) ?? undefined;
    },
    /** `false` si la reserva del archivo caducó y ya lo tiene otro proceso. */
    acceptAsset: (task: ValidationTask, result: { contentType: string; media: VerifiedMedia }) =>
      flag('accept_asset', {
        p_owner: task.ownerId,
        p_asset: task.assetId,
        p_attempt: task.attempt,
        p_content_type: result.contentType,
        p_probe: result.media,
      }),
    rejectAsset: (task: ValidationTask, reason: RejectionReason) =>
      flag('reject_asset', {
        p_owner: task.ownerId,
        p_asset: task.assetId,
        p_attempt: task.attempt,
        p_reason: reason,
      }),
    async saveVariant(variant: {
      ownerId: string;
      assetId: string;
      kind: 'proxy' | 'thumbnail' | 'waveform';
      key: string;
      bytes: number;
    }): Promise<void> {
      await call('save_asset_variant', {
        p_owner: variant.ownerId,
        p_asset: variant.assetId,
        p_kind: variant.kind,
        p_r2_key: variant.key,
        p_bytes: variant.bytes,
      });
    },

    async claimDeletions(limit: number): Promise<StorageDeletion[]> {
      return z
        .array(deletionSchema)
        .parse(await call('claim_storage_deletions', { p_limit: limit }));
    },
    async finishDeletion(key: string): Promise<void> {
      await call('finish_storage_deletion', { p_r2_key: key });
    },

    async reserveRender(ownerId: string, jobId: string, seconds: number): Promise<void> {
      await call('reserve_render_seconds', {
        p_owner: ownerId,
        p_reference: jobId,
        p_seconds: Math.ceil(seconds),
      });
    },
    settleRender: (ownerId: string, jobId: string, seconds: number) =>
      flag('settle_render_seconds', {
        p_owner: ownerId,
        p_reference: jobId,
        p_seconds: Math.ceil(seconds),
      }),
    releaseRender: (ownerId: string, jobId: string) =>
      flag('release_render_seconds', { p_owner: ownerId, p_reference: jobId }),

    async aiStatus(ownerId: string): Promise<AiStatus> {
      return aiStatusSchema.parse(await call('ai_status', { p_owner: ownerId }));
    },
    /** Aparta un uso antes de llamar a la API. Falla si el plan o cualquiera de los límites lo impide. */
    async reserveAi(ownerId: string, kind: string): Promise<AiReservation> {
      return aiReservationSchema.parse(
        await call('reserve_ai_request', { p_owner: ownerId, p_kind: kind }),
      );
    },
    /**
     * `released` si la API no la cobró; `wasted` si pudo cobrarla sin dar nada útil. `false` si ya estaba
     * cerrada.
     */
    closeAi: (ownerId: string, id: string, outcome: 'done' | 'wasted' | 'released') =>
      flag('close_ai_request', { p_owner: ownerId, p_request: id, p_outcome: outcome }),

    /** Devuelve el cliente que ha quedado asociado, que puede ser otro si había uno antes. */
    async linkStripeCustomer(ownerId: string, customerId: string): Promise<string> {
      return z
        .string()
        .parse(await call('link_stripe_customer', { p_owner: ownerId, p_customer_id: customerId }));
    },
    /** `false` si ese pago ya estaba apuntado. */
    recordPurchase: (purchase: Purchase) =>
      flag('record_purchase', {
        p_session_id: purchase.sessionId,
        p_payment_intent_id: purchase.paymentIntentId,
        p_customer_id: purchase.customerId,
        p_product_id: purchase.productId,
        p_amount_cents: purchase.amountCents,
        p_currency: purchase.currency,
      }),
    /** Apunta que alguien lo quiere, sin cobrar. `false` si ya lo había pedido. */
    requestOrder: (ownerId: string, item: string, amountCents: number | null) =>
      flag('request_order', { p_owner: ownerId, p_item: item, p_amount_cents: amountCents }),
    /** `false` si no era de la tienda o ya estaba devuelta. */
    refundPurchase: (paymentIntentId: string) =>
      flag('refund_purchase', { p_payment_intent_id: paymentIntentId }),
    async applySubscriptionChange(
      change: SubscriptionChange,
      authoritative = false,
    ): Promise<EventOutcome> {
      return outcomeSchema.parse(
        await call('apply_subscription_event', {
          p_event_id: change.eventId,
          p_event_type: change.eventType,
          p_event_at: change.eventAt.toISOString(),
          p_customer_id: change.customerId,
          p_subscription_id: change.subscriptionId,
          p_plan_id: change.planId,
          p_status: change.status,
          p_period_end: change.periodEnd.toISOString(),
          p_cancel_at_period_end: change.cancelAtPeriodEnd,
          p_authoritative: authoritative,
        }),
      );
    },
  };
}

export type CloudDatabase = ReturnType<typeof createCloudDatabase>;
