import { z } from 'zod';
import type { SubscriptionStatus } from '../billing/subscription-event';

export const planIdSchema = z.enum(['free', 'creator', 'pro', 'studio']);
export type PlanId = z.infer<typeof planIdSchema>;

/** Fila de la tabla `plans`, que es donde se deciden los límites. */
export const planSchema = z
  .object({
    id: planIdSchema,
    rank: z.int(),
    max_projects: z.int(),
    storage_bytes: z.int(),
    max_file_bytes: z.int(),
    max_media_seconds: z.int(),
    render_seconds_per_month: z.int(),
    max_export_seconds: z.int(),
    max_export_short_side: z.int(),
    ai_requests_per_month: z.int(),
    provisional: z.boolean(),
  })
  .transform((row) => ({
    id: row.id,
    rank: row.rank,
    maxProjects: row.max_projects,
    storageBytes: row.storage_bytes,
    maxFileBytes: row.max_file_bytes,
    maxMediaSeconds: row.max_media_seconds,
    renderSecondsPerMonth: row.render_seconds_per_month,
    maxExportSeconds: row.max_export_seconds,
    maxExportShortSide: row.max_export_short_side,
    aiRequestsPerMonth: row.ai_requests_per_month,
    provisional: row.provisional,
  }));
export type Plan = z.infer<typeof planSchema>;

export interface SubscriptionState {
  planId: PlanId;
  status: SubscriptionStatus;
  periodEnd: Date;
}

const ENTITLING: ReadonlySet<SubscriptionStatus> = new Set(['trialing', 'active', 'past_due']);
/** Cubre un webhook de renovación que llega tarde. */
const GRACE_MS = 3 * 24 * 60 * 60 * 1000;

/** Plan vigente. Lo que se aplica al reservar es `private.effective_plan` (SQL), con las mismas reglas. */
export function resolvePlan(
  plans: readonly Plan[],
  subscriptions: readonly SubscriptionState[],
  now: Date,
): Plan {
  const granted = new Set<PlanId>(['free']);
  for (const { planId, status, periodEnd } of subscriptions) {
    if (ENTITLING.has(status) && now.getTime() < periodEnd.getTime() + GRACE_MS)
      granted.add(planId);
  }
  const best = plans
    .filter((plan) => granted.has(plan.id))
    .reduce<Plan | undefined>((top, plan) => (top && top.rank > plan.rank ? top : plan), undefined);
  if (!best) throw new Error('Falta el plan gratuito en la tabla de planes');
  return best;
}

export interface Usage {
  storageBytes: number;
  renderSeconds: number;
  projects: number;
}

export interface Remaining {
  storageBytes: number;
  renderSeconds: number;
  projects: number;
}

/** Nunca negativo: tras bajar de plan se puede estar por encima del límite sin perder nada. */
export const remaining = (plan: Plan, usage: Usage): Remaining => ({
  storageBytes: Math.max(0, plan.storageBytes - usage.storageBytes),
  renderSeconds: Math.max(0, plan.renderSecondsPerMonth - usage.renderSeconds),
  projects: Math.max(0, plan.maxProjects - usage.projects),
});

export type ExportDenial = 'export_resolution' | 'export_too_long' | 'render_quota_exceeded';

/** La resolución solo se comprueba aquí; la duración y los minutos los repite la reserva en SQL. */
export function checkExport(
  request: { width: number; height: number; seconds: number },
  plan: Plan,
  usage: Usage,
): ExportDenial | undefined {
  if (Math.min(request.width, request.height) > plan.maxExportShortSide) return 'export_resolution';
  if (request.seconds > plan.maxExportSeconds) return 'export_too_long';
  if (request.seconds > remaining(plan, usage).renderSeconds) return 'render_quota_exceeded';
  return undefined;
}
