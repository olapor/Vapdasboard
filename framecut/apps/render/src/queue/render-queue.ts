import type { Pool, PoolClient } from 'pg';
import type { FailureCode } from '../failure';

/** Un trabajo que este worker tiene reservado. */
export interface ClaimedJob {
  id: string;
  ownerId: string;
  document: unknown;
  settings: unknown;
  attempt: number;
  maxAttempts: number;
  /** Clave de la reserva: todo lo que se escriba después la exige. */
  lease: string;
}

export interface NewJob {
  ownerId: string;
  document: unknown;
  settings: unknown;
  maxAttempts?: number;
}

export interface QueueOptions {
  leaseSeconds: number;
  retryBaseSeconds: number;
}

type LeaseRef = Pick<ClaimedJob, 'id' | 'lease'>;
export type JobStatus = 'queued' | 'running' | 'succeeded' | 'failed' | 'canceled';

/** Cada espera es cuatro veces la anterior, con un tope de una hora. */
const RETRY_FACTOR = 4;
const MAX_RETRY_SECONDS = 3600;

export type RenderQueue = ReturnType<typeof createRenderQueue>;

/**
 * Cola sobre `render_jobs`. La hora es siempre la de la base de datos. Cada cambio de estado es una
 * sola sentencia que comprueba el estado anterior: si devuelve `false`, el trabajo ya no era de quien
 * lo pide y no ha cambiado nada.
 */
export function createRenderQueue(pool: Pool, { leaseSeconds, retryBaseSeconds }: QueueOptions) {
  const change = async (sql: string, values: unknown[]): Promise<boolean> => {
    const { rowCount } = await pool.query(sql, values);
    return rowCount === 1;
  };

  return {
    /** Quien la llama ya ha comprobado los permisos y la cuota, y ha validado el documento. */
    async enqueue({ ownerId, document, settings, maxAttempts = 3 }: NewJob): Promise<string> {
      const { rows } = await pool.query<{ id: string }>(
        `insert into public.render_jobs (owner_id, document, settings, max_attempts)
         values ($1, $2, $3, $4) returning id`,
        [ownerId, JSON.stringify(document), JSON.stringify(settings), maxAttempts],
      );
      if (!rows[0]) throw new Error('No se ha creado el trabajo');
      return rows[0].id;
    },

    /** Toma el siguiente trabajo. Dos workers a la vez nunca reciben el mismo. */
    async claim(): Promise<ClaimedJob | undefined> {
      return inTransaction(pool, async (client) => {
        await recoverExpired(client, retryBaseSeconds);
        const { rows } = await client.query<ClaimedJob>(
          `with next as materialized (
             select id from public.render_jobs
             where status = 'queued' and run_after <= now()
             order by run_after, created_at
             limit 1
             for update skip locked
           )
           update public.render_jobs job
           set status = 'running',
               attempts = job.attempts + 1,
               progress = 0,
               started_at = coalesce(job.started_at, now()),
               lease_token = gen_random_uuid(),
               lease_expires_at = now() + make_interval(secs => $1)
           from next
           where job.id = next.id
           returning job.id, job.owner_id as "ownerId", job.document, job.settings,
             job.attempts as attempt, job.max_attempts as "maxAttempts", job.lease_token as lease`,
          [leaseSeconds],
        );
        return rows[0];
      });
    },

    /** Renueva la reserva y guarda el progreso. `false`: cancelado, borrado o en manos de otro. */
    heartbeat: ({ id, lease }: LeaseRef, progress: number) =>
      change(
        `update public.render_jobs
         set lease_expires_at = now() + make_interval(secs => $3), progress = greatest(progress, $4)
         where id = $1 and lease_token = $2 and status = 'running'`,
        [id, lease, leaseSeconds, progress],
      ),

    succeed: ({ id, lease }: LeaseRef, output: { key: string; bytes: number }) =>
      change(
        `update public.render_jobs
         set status = 'succeeded', progress = 1, output_key = $3, output_bytes = $4,
             finished_at = now(), lease_token = null, lease_expires_at = null
         where id = $1 and lease_token = $2 and status = 'running'`,
        [id, lease, output.key, output.bytes],
      ),

    fail: ({ id, lease }: LeaseRef, code: FailureCode) =>
      change(
        `update public.render_jobs
         set status = 'failed', error_code = $3, finished_at = now(),
             lease_token = null, lease_expires_at = null
         where id = $1 and lease_token = $2 and status = 'running'`,
        [id, lease, code],
      ),

    /** Lo devuelve para otro intento, después de una espera. */
    retry: ({ id, lease }: LeaseRef) =>
      change(
        `update public.render_jobs
         set status = 'queued', progress = 0, lease_token = null, lease_expires_at = null,
             run_after = now() + ${retryDelay('$3')}
         where id = $1 and lease_token = $2 and status = 'running'`,
        [id, lease, retryBaseSeconds],
      ),

    /** Lo devuelve como si no se hubiera empezado: el worker se apaga. */
    release: ({ id, lease }: LeaseRef) =>
      change(
        `update public.render_jobs
         set status = 'queued', progress = 0, attempts = attempts - 1, run_after = now(),
             lease_token = null, lease_expires_at = null
         where id = $1 and lease_token = $2 and status = 'running'`,
        [id, lease],
      ),

    /**
     * Cancela un trabajo de ese dueño. Si está en marcha, al worker le falla la siguiente renovación
     * y lo detiene.
     */
    cancel: (id: string, ownerId: string) =>
      change(
        `update public.render_jobs
         set status = 'canceled', finished_at = now(), lease_token = null, lease_expires_at = null
         where id = $1 and owner_id = $2 and status in ('queued', 'running')`,
        [id, ownerId],
      ),

    async status(id: string): Promise<JobStatus | undefined> {
      const { rows } = await pool.query<{ status: JobStatus }>(
        'select status from public.render_jobs where id = $1',
        [id],
      );
      return rows[0]?.status;
    },
  };
}

const retryDelay = (base: string) =>
  `make_interval(secs => least(${MAX_RETRY_SECONDS}, ${base}::float8 * ${RETRY_FACTOR} ^ (attempts - 1)))`;

/**
 * Recoge los trabajos cuyo worker ha dejado de dar señales. Los que ya han agotado sus intentos fallan:
 * un documento capaz de tumbar al worker no puede hacerlo para siempre.
 */
async function recoverExpired(client: PoolClient, retryBaseSeconds: number): Promise<void> {
  await client.query(
    `with expired as materialized (
       select id from public.render_jobs
       where status = 'running' and lease_expires_at < now()
       for update skip locked
     )
     update public.render_jobs
     set status = case when attempts < max_attempts then 'queued' else 'failed' end,
         error_code = case when attempts < max_attempts then null else 'worker-lost' end,
         finished_at = case when attempts < max_attempts then null else now() end,
         run_after = now() + ${retryDelay('$1')},
         progress = 0, lease_token = null, lease_expires_at = null
     where id in (select id from expired)`,
    [retryBaseSeconds],
  );
}

async function inTransaction<T>(pool: Pool, work: (client: PoolClient) => Promise<T>): Promise<T> {
  const client = await pool.connect();
  let failure: Error | undefined;
  try {
    await client.query('begin');
    const result = await work(client);
    await client.query('commit');
    return result;
  } catch (error) {
    failure = error instanceof Error ? error : new Error(String(error));
    throw error;
  } finally {
    // Una conexión con la transacción a medias no se reutiliza: se cierra, y eso la deshace.
    client.release(failure);
  }
}
