import { describe, expect, it } from 'vitest';
import { checkExport, planSchema, remaining, resolvePlan } from './entitlements';
import type { SubscriptionState } from './entitlements';

const plan = (id: string, rank: number) =>
  planSchema.parse({
    ...{ id, rank, max_projects: 2, storage_bytes: 100, max_file_bytes: 50, max_media_seconds: 60 },
    ...{ render_seconds_per_month: 100, max_export_seconds: 80, max_export_short_side: 1080 },
    ai_requests_per_month: 0,
    provisional: true,
  });
const plans = [plan('pro', 2), plan('free', 0), plan('creator', 1)];
const now = new Date('2026-01-10T00:00:00Z');
const subscription = (
  planId: SubscriptionState['planId'],
  status: SubscriptionState['status'] = 'active',
  end = '2026-02-01',
): SubscriptionState => ({ planId, status, periodEnd: new Date(end) });

describe('plan vigente', () => {
  it('es el gratuito sin suscripción, y el mejor si hay varias', () => {
    expect(resolvePlan(plans, [], now).id).toBe('free');
    const both = [subscription('creator'), subscription('pro')];
    expect(resolvePlan(plans, both, now).id).toBe('pro');
    const mixed = [subscription('creator'), subscription('pro', 'unpaid')];
    expect(resolvePlan(plans, mixed, now).id).toBe('creator');
  });

  it('da tres días de margen tras el final del periodo', () => {
    const at = (end: string) => resolvePlan(plans, [subscription('pro', 'active', end)], now).id;
    expect(at('2026-01-07T00:00:01Z')).toBe('pro');
    expect(at('2026-01-07T00:00:00Z')).toBe('free');
  });
});

describe('límites', () => {
  const usage = { storageBytes: 500, renderSeconds: 40, projects: 1 };

  it('lo que queda nunca es negativo', () => {
    expect(remaining(plan('free', 0), usage)).toEqual({
      ...{ storageBytes: 0, renderSeconds: 60, projects: 1 },
    });
  });

  it('comprueba resolución, duración y minutos', () => {
    const check = (width: number, height: number, seconds: number) =>
      checkExport({ width, height, seconds }, plan('free', 0), usage);
    expect(check(1920, 1080, 60)).toBeUndefined();
    expect(check(1080, 1920, 60)).toBeUndefined();
    expect(check(3840, 2160, 60)).toBe('export_resolution');
    expect(check(1920, 1080, 81)).toBe('export_too_long');
    expect(check(1920, 1080, 61)).toBe('render_quota_exceeded');
  });
});
