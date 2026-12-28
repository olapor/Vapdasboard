import type { CloudDatabase } from '../database/cloud-database';
import { CloudError } from '../database/rpc';
import type { AiRequest, AiResults } from './contract';
import { AiError } from './messages-client';
import type { AiFailure, Ask } from './messages-client';
import { questionFor, readAnswer } from './tasks';

const STATUS: Record<AiFailure, number> = {
  ai_unavailable: 503,
  ai_overloaded: 503,
  ai_timeout: 504,
  ai_refused: 422,
  ai_bad_result: 502,
};

export interface AiDependencies {
  database: Pick<CloudDatabase, 'reserveAi' | 'closeAi'>;
  ask: Ask;
  /** Fallos que el propietario debe poder ver. Nunca llevan textos. */
  report: (error: unknown) => void;
}

export interface AiOutcome {
  result: AiResults[AiRequest['kind']];
  used: number;
  limit: number;
}

/**
 * Reserva un uso, pregunta y cierra la reserva según lo que haya pasado. La base de datos decide si se
 * puede: sin reserva no hay llamada.
 */
export async function runAi(
  { database, ask, report }: AiDependencies,
  ownerId: string,
  request: AiRequest,
): Promise<AiOutcome> {
  const { id, used, limit } = await database.reserveAi(ownerId, request.kind).catch((error) => {
    // Deja sin función a quien la paga: solo lo arregla el propietario.
    if (error instanceof CloudError && error.code === 'ai_global_limit') report(error);
    throw error;
  });
  const close = async (outcome: 'done' | 'wasted' | 'released') => {
    // Si no se puede cerrar, la reserva se queda contada. No es motivo para perder el resultado.
    await database.closeAi(ownerId, id, outcome).catch(report);
  };
  try {
    const result = readAnswer(request, await ask(questionFor(request)));
    if (!result) throw new AiError('ai_bad_result', true, `respuesta no válida (${request.kind})`);
    await close('done');
    return { result, used, limit };
  } catch (error) {
    await close(error instanceof AiError && !error.billed ? 'released' : 'wasted');
    if (!(error instanceof AiError)) throw error;
    report(error);
    throw new CloudError(error.code, STATUS[error.code]);
  }
}
