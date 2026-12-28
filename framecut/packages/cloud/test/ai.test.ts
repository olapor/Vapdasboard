import { randomUUID } from 'node:crypto';
import { afterAll, beforeAll, beforeEach, describe, expect, it } from 'vitest';
import { outcomes, socket, TestDatabase } from './postgres/database';

describe.skipIf(!socket)('usos de IA', () => {
  let db: TestDatabase;
  let ana: string;
  beforeAll(async () => {
    db = await TestDatabase.create();
  });
  afterAll(() => db.close());
  beforeEach(async () => {
    await db.owner.query('delete from public.ai_requests');
    await db.owner.query('update public.ai_limits set requests_per_month = 500');
    ana = await db.signUp();
  });

  /** Reserva y cierra, como una petición que sale bien. */
  const use = async (owner = ana, outcome: 'done' | 'wasted' = 'done') => {
    const { id } = await db.server.reserveAi(owner, 'fix');
    await db.server.closeAi(owner, id, outcome);
  };
  const fill = (owner: string, count: number, status = 'done') =>
    db.owner.query(
      `insert into public.ai_requests (owner_id, kind, status)
       select $1, 'fix', $3 from generate_series(1, $2)`,
      [owner, count, status],
    );

  it('sin plan de pago vigente no se puede, y no queda nada apuntado', async () => {
    const rejected = { code: 'ai_plan_required', status: 403 };
    await expect(db.server.reserveAi(ana, 'fix')).rejects.toMatchObject(rejected);
    await db.subscribe(ana, 'pro', 'unpaid');
    await db.subscribe(await db.signUp(), 'pro');
    await expect(db.server.reserveAi(ana, 'fix')).rejects.toMatchObject(rejected);
    expect(await db.count('ai_requests')).toBe(0);
    expect(await db.server.aiStatus(ana)).toEqual({
      used: 0,
      limit: 0,
      plans: [
        { id: 'creator', limit: 30 },
        { id: 'pro', limit: 100 },
        { id: 'studio', limit: 200 },
      ],
    });
  });

  it('el plan gratuito no puede tenerlos ni por error', async () => {
    const sql = `update public.plans set ai_requests_per_month = 5 where id = 'free'`;
    await expect(db.owner.query(sql)).rejects.toThrow('plans_free_has_no_ai');
  });

  it('una suscripción terminada deja de darlos', async () => {
    const { subscription } = await db.subscribe(ana, 'creator');
    await use();
    await db.owner.query(
      `update public.subscriptions set current_period_end = now() - interval '4 days'
       where stripe_subscription_id = $1`,
      [subscription],
    );
    await expect(db.server.reserveAi(ana, 'fix')).rejects.toThrow('ai_plan_required');
  });

  it('reservas simultáneas no pasan del límite de la persona', async () => {
    await db.subscribe(ana, 'creator');
    await fill(ana, 29);
    const results = await outcomes(
      Array.from({ length: 6 }, () => db.server.reserveAi(ana, 'moments')),
    );
    expect(results.filter((result) => result === 'ok')).toHaveLength(1);
    expect(results.filter((result) => result === 'ai_quota_exceeded')).toHaveLength(5);
    expect(await db.server.aiStatus(ana)).toMatchObject({ used: 30, limit: 30 });
  });

  it('reservas simultáneas de varias cuentas no pasan del tope de todos', async () => {
    await db.owner.query('update public.ai_limits set requests_per_month = 3');
    const owners = await Promise.all(Array.from({ length: 8 }, () => db.signUp()));
    for (const owner of owners) await db.subscribe(owner, 'studio');
    const results = await outcomes(owners.map((owner) => db.server.reserveAi(owner, 'publish')));
    expect(results.filter((result) => result === 'ok')).toHaveLength(3);
    expect(results.filter((result) => result === 'ai_global_limit')).toHaveLength(5);
  });

  it('dos a la vez como mucho, y una interrumpida no bloquea para siempre', async () => {
    await db.subscribe(ana, 'creator');
    await db.server.reserveAi(ana, 'fix');
    await db.server.reserveAi(ana, 'fix');
    await expect(db.server.reserveAi(ana, 'fix')).rejects.toMatchObject({
      code: 'ai_busy',
      status: 429,
    });
    await db.owner.query(`update public.ai_requests set created_at = now() - interval '4 minutes'`);
    // Pudo cobrarse: se puede seguir, pero cuenta.
    expect(await db.server.reserveAi(ana, 'fix')).toMatchObject({ used: 3, limit: 30 });
  });

  it('lo que la API no cobró se devuelve, una vez y solo a su dueño', async () => {
    await db.subscribe(ana, 'creator');
    const { id } = await db.server.reserveAi(ana, 'fix');
    expect(await db.server.closeAi(await db.signUp(), id, 'released')).toBe(false);
    expect(await db.server.closeAi(ana, id, 'released')).toBe(true);
    expect(await db.server.closeAi(ana, id, 'released')).toBe(false);
    expect(await db.count('ai_requests')).toBe(0);

    const { id: finished } = await db.server.reserveAi(ana, 'fix');
    await db.server.closeAi(ana, finished, 'done');
    expect(await db.server.closeAi(ana, finished, 'released')).toBe(false);
    expect((await db.server.aiStatus(ana)).used).toBe(1);
  });

  it('lo cobrado sin resultado no lo paga la persona, pero cuenta en el tope y no es infinito', async () => {
    await db.subscribe(ana, 'creator');
    await use(ana, 'wasted');
    expect((await db.server.aiStatus(ana)).used).toBe(0);
    await db.owner.query('update public.ai_limits set requests_per_month = 1');
    await expect(db.server.reserveAi(ana, 'fix')).rejects.toThrow('ai_global_limit');
    await db.owner.query('update public.ai_limits set requests_per_month = 500');
    await fill(ana, 59, 'wasted');
    await expect(db.server.reserveAi(ana, 'fix')).rejects.toThrow('ai_quota_exceeded');
  });

  it('cada mes empieza de cero', async () => {
    await db.subscribe(ana, 'creator');
    await fill(ana, 30);
    await db.owner.query(`update public.ai_requests set period = '2020-01-01'`);
    expect(await db.server.reserveAi(ana, 'fix')).toMatchObject({ used: 1 });
  });

  it('al borrar la cuenta se olvida de quién era, pero el gasto sigue contando', async () => {
    await db.subscribe(ana, 'creator', 'active');
    await use();
    await db.owner.query(`update public.subscriptions set status = 'canceled'`);
    await db.deleteAccount(ana);
    expect(await db.count('ai_requests', 'owner_id is null')).toBe(1);
  });

  it('rechaza un tipo o un cierre desconocidos', async () => {
    await db.subscribe(ana, 'creator');
    await expect(db.server.reserveAi(ana, 'otra')).rejects.toThrow('ai_requests_kind_check');
    await expect(
      db.caller('service_role')('close_ai_request', {
        p_owner: ana,
        p_request: randomUUID(),
        p_outcome: 'otro',
      }),
    ).rejects.toThrow('invalid_outcome');
  });
});
