import type { Logger } from '../log';
import type { ClaimedJob, RenderQueue } from './render-queue';

/** Ya no es nuestro: se ha cancelado, borrado o lo tiene otro worker. No hay nada que escribir en él. */
export class LeaseLost extends Error {
  constructor() {
    super('Reserva perdida');
    this.name = 'LeaseLost';
  }
}

export interface Lease {
  /** Se cancela con `LeaseLost` en cuanto se sabe que el trabajo ya no es nuestro. */
  signal: AbortSignal;
  report: (progress: number) => void;
  stop: () => Promise<void>;
}

export interface LeaseOptions {
  leaseSeconds: number;
  heartbeatSeconds: number;
}

/**
 * Mantiene la reserva mientras se trabaja. El progreso viaja en la misma escritura: por muchos
 * fotogramas que avance, la base de datos recibe una por latido.
 */
export function holdLease(
  queue: Pick<RenderQueue, 'heartbeat'>,
  job: ClaimedJob,
  { leaseSeconds, heartbeatSeconds }: LeaseOptions,
  logger: Logger,
): Lease {
  const lost = new AbortController();
  let progress = 0;
  let renewed = performance.now();
  let stopped = false;
  let beating: Promise<void> = Promise.resolve();

  const beat = async () => {
    const asked = performance.now();
    try {
      if (await queue.heartbeat(job, progress)) renewed = asked;
      else lost.abort(new LeaseLost());
    } catch (error) {
      logger.error('heartbeat-failed', error);
    }
  };
  // Aparte del latido: si la base de datos no responde, tampoco vuelve la consulta. Pasado el plazo,
  // otro worker puede haberlo recogido ya.
  const expiry = setInterval(() => {
    if (performance.now() - renewed > leaseSeconds * 1000) lost.abort(new LeaseLost());
  }, 500);
  const timer = setInterval(() => {
    // Un latido lento no acumula otros detrás.
    beating = beating.then(() => (stopped || lost.signal.aborted ? undefined : beat()));
  }, heartbeatSeconds * 1000);

  return {
    signal: lost.signal,
    report: (value) => (progress = value),
    async stop() {
      stopped = true;
      clearInterval(timer);
      clearInterval(expiry);
      await beating;
    },
  };
}
