import { afterAll, beforeAll, beforeEach, describe, expect, test } from 'vitest';
import { silentLogger } from '../src/log';
import { holdLease, LeaseLost } from '../src/queue/lease';
import { createRenderQueue } from '../src/queue/render-queue';
import type { RenderQueue } from '../src/queue/render-queue';
import { createDatabase, hasPostgres } from './postgres';
import type { TestDatabase } from './postgres';

describe.skipIf(!hasPostgres())('cola de exportación', () => {
  let database: TestDatabase;
  let queue: RenderQueue;
  let owner: string;

  beforeAll(async () => {
    database = await createDatabase();
    queue = createRenderQueue(database.pool, { leaseSeconds: 30, retryBaseSeconds: 10 });
    owner = await database.createUser();
  });
  beforeEach(() => database.pool.query('truncate public.render_jobs'));
  afterAll(() => database.close());

  const add = (maxAttempts = 3) =>
    queue.enqueue({ ownerId: owner, document: { a: 1 }, settings: { b: 2 }, maxAttempts });
  const row = async (id: string) => {
    const { rows } = await database.pool.query(
      `select *, extract(epoch from run_after - now())::float8 as wait
       from public.render_jobs where id = $1`,
      [id],
    );
    return rows[0];
  };
  const claimed = async () => {
    const job = await queue.claim();
    if (!job) throw new Error('No había trabajo');
    return job;
  };
  const expire = (id: string) =>
    database.pool.query(
      `update public.render_jobs set lease_expires_at = now() - interval '1 second' where id = $1`,
      [id],
    );
  const readyNow = (id: string) =>
    database.pool.query('update public.render_jobs set run_after = now() where id = $1', [id]);

  test('entrega el documento y los ajustes tal como se guardaron, en orden de llegada', async () => {
    const first = await add();
    const second = await add();
    const job = await claimed();
    expect(job).toMatchObject({
      id: first,
      ownerId: owner,
      document: { a: 1 },
      settings: { b: 2 },
      attempt: 1,
      maxAttempts: 3,
    });
    expect((await claimed()).id).toBe(second);
    expect(await queue.claim()).toBeUndefined();
  });

  test('muchos workers a la vez no repiten ni se dejan ninguno', async () => {
    const ids = await Promise.all(Array.from({ length: 60 }, () => add()));
    const drain = async () => {
      const taken: string[] = [];
      for (let job = await queue.claim(); job; job = await queue.claim()) taken.push(job.id);
      return taken;
    };
    const taken = (await Promise.all(Array.from({ length: 8 }, drain))).flat();
    expect(taken).toHaveLength(60);
    expect(new Set(taken)).toEqual(new Set(ids));
  });

  test('un trabajo cuya reserva caduca pasa a otro, y el anterior ya no puede tocarlo', async () => {
    const id = await add();
    const old = await claimed();
    await expire(id);
    expect(await queue.claim()).toBeUndefined(); // Vuelve a la cola, con espera.
    expect(await row(id)).toMatchObject({ status: 'queued', attempts: 1, lease_token: null });
    await readyNow(id);
    const current = await claimed();
    expect(current.attempt).toBe(2);

    expect(await queue.heartbeat(old, 0.9)).toBe(false);
    expect(await queue.succeed(old, { key: 'viejo', bytes: 1 })).toBe(false);
    expect(await queue.fail(old, 'internal')).toBe(false);
    expect(await queue.retry(old)).toBe(false);
    expect(await queue.release(old)).toBe(false);
    expect(await row(id)).toMatchObject({ status: 'running', lease_token: current.lease });

    expect(await queue.succeed(current, { key: 'nuevo', bytes: 7 })).toBe(true);
    expect(await row(id)).toMatchObject({ status: 'succeeded', output_key: 'nuevo', progress: 1 });
    expect(await queue.succeed(current, { key: 'otra vez', bytes: 7 })).toBe(false);
  });

  test('si el worker muere en todos los intentos, el trabajo falla', async () => {
    const id = await add(2);
    for (let attempt = 1; attempt <= 2; attempt++) {
      await readyNow(id);
      expect((await claimed()).attempt).toBe(attempt);
      await expire(id);
      await queue.claim();
    }
    expect(await row(id)).toMatchObject({ status: 'failed', error_code: 'worker-lost' });
  });

  test('cada reintento espera más que el anterior', async () => {
    const id = await add(5);
    for (const wait of [10, 40, 160, 640]) {
      await readyNow(id);
      expect(await queue.retry(await claimed())).toBe(true);
      const { wait: actual, status } = await row(id);
      expect(status).toBe('queued');
      expect(Math.abs(actual - wait)).toBeLessThan(2);
      expect(await queue.claim()).toBeUndefined();
    }
  });

  test('apagar un worker no gasta un intento ni hace esperar', async () => {
    const id = await add();
    expect(await queue.release(await claimed())).toBe(true);
    expect(await row(id)).toMatchObject({ status: 'queued', attempts: 0 });
    expect(await claimed()).toMatchObject({ id, attempt: 1 });
  });

  test('solo cancela el dueño, y solo lo que no ha terminado', async () => {
    const stranger = await database.createUser();
    const waiting = await add();
    expect(await queue.cancel(waiting, stranger)).toBe(false);
    expect(await queue.cancel(waiting, owner)).toBe(true);
    expect(await queue.claim()).toBeUndefined();

    await add();
    const running = await claimed();
    expect(await queue.cancel(running.id, owner)).toBe(true);
    expect(await queue.heartbeat(running, 0.5)).toBe(false);
    expect(await queue.status(running.id)).toBe('canceled');

    await add();
    const done = await claimed();
    await queue.succeed(done, { key: 'k', bytes: 1 });
    expect(await queue.cancel(done.id, owner)).toBe(false);
  });

  test('el progreso no retrocede ni se escribe más de una vez por latido', async () => {
    const id = await add();
    const job = await claimed();
    let writes = 0;
    const lease = holdLease(
      { heartbeat: (ref, progress) => (writes++, queue.heartbeat(ref, progress)) },
      job,
      { leaseSeconds: 30, heartbeatSeconds: 0.2 },
      silentLogger,
    );
    for (let i = 1; i <= 500; i++) {
      lease.report(i / 1000);
      await new Promise((resolve) => setTimeout(resolve, 1));
    }
    await lease.stop();
    expect(writes).toBeGreaterThan(0);
    expect(writes).toBeLessThan(8);
    const { progress } = await row(id);
    expect(progress).toBeGreaterThan(0.1);
    await queue.heartbeat(job, 0.01);
    expect((await row(id)).progress).toBe(progress);
  });

  test('un worker sin base de datos se detiene antes de que otro recoja su trabajo', async () => {
    await add();
    const job = await claimed();
    const lease = holdLease(
      { heartbeat: () => new Promise<boolean>(() => undefined) },
      job,
      { leaseSeconds: 0.5, heartbeatSeconds: 0.1 },
      silentLogger,
    );
    await new Promise((resolve) => lease.signal.addEventListener('abort', resolve));
    expect(lease.signal.reason).toBeInstanceOf(LeaseLost);
  });

  test('la base de datos rechaza estados imposibles', async () => {
    const id = await add();
    const set = (change: string) =>
      database.pool.query(`update public.render_jobs set ${change} where id = $1`, [id]);
    for (const change of [
      `status = 'otro'`,
      `status = 'running'`,
      `status = 'succeeded', finished_at = now()`,
      `status = 'failed', finished_at = now()`,
      `status = 'canceled'`,
      `error_code = 'internal'`,
      `status = 'failed', finished_at = now(), error_code = 'Error en /srv/x'`,
      `progress = 1.5`,
      `progress = 'NaN'`,
      `attempts = 9`,
      `document = '[]'`,
    ]) {
      await expect(set(change), change).rejects.toMatchObject({ code: '23514' });
    }
  });

  describe('aislamiento entre usuarios', () => {
    /** Una consulta como la haría un cliente de Supabase con la sesión de ese usuario. */
    const as = async (user: string | null, sql: string, values: unknown[] = []) => {
      const client = await database.pool.connect();
      try {
        await client.query('begin');
        await client.query(`set local role ${user === null ? 'anon' : 'authenticated'}`);
        await client.query(`select set_config('request.jwt.claims', $1, true)`, [
          user === null ? '' : JSON.stringify({ sub: user }),
        ]);
        return (await client.query(sql, values)).rows;
      } finally {
        await client.query('rollback');
        client.release();
      }
    };
    const list = 'select id, status, progress from public.render_jobs';
    const denied = { code: '42501' };

    test('cada uno ve solo sus trabajos', async () => {
      const other = await database.createUser();
      const mine = await add();
      const theirs = await queue.enqueue({ ownerId: other, document: {}, settings: {} });
      expect(await as(owner, list)).toMatchObject([{ id: mine }]);
      expect(await as(other, list)).toMatchObject([{ id: theirs }]);
      expect(await as(owner, `${list} where id = $1`, [theirs])).toEqual([]);
      await expect(as(null, list)).rejects.toMatchObject(denied);
    });

    test('nadie escribe desde el cliente, ni en lo suyo', async () => {
      const id = await add();
      for (const [sql, values] of [
        [`update public.render_jobs set status = 'canceled' where id = $1`, [id]],
        ['delete from public.render_jobs where id = $1', [id]],
        [
          `insert into public.render_jobs (owner_id, document, settings) values ($1, '{}', '{}')`,
          [owner],
        ],
      ] as const) {
        await expect(as(owner, sql, [...values]), sql).rejects.toMatchObject(denied);
      }
    });

    test('la reserva y la ruta del archivo no salen del servidor', async () => {
      await add();
      for (const column of ['lease_token', 'output_key', 'document', '*']) {
        await expect(as(owner, `select ${column} from public.render_jobs`)).rejects.toMatchObject(
          denied,
        );
      }
    });

    test('borrar la cuenta borra sus trabajos', async () => {
      const leaving = await database.createUser();
      const id = await queue.enqueue({ ownerId: leaving, document: {}, settings: {} });
      await database.pool.query('delete from auth.users where id = $1', [leaving]);
      expect(await queue.status(id)).toBeUndefined();
    });
  });
});
