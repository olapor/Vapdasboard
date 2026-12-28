import { aiRequestSchema, createAsk, runAi } from '@framecut/cloud';
import { readJson, reply, withAccount } from '@/server/api';
import { cloudConfig } from '@/server/cloud';
import { serverDatabase } from '@/server/maintenance';

/** Más que el texto más largo que se admite, aunque cada letra ocupe cuatro bytes. */
const MAX_BYTES = 256 * 1024;

/** Cuántos usos quedan este mes, y qué da cada plan. */
export const GET = (request: Request) =>
  withAccount(request, async (ownerId) => reply(await serverDatabase().aiStatus(ownerId)), 'ai');

/** El plan y los límites los comprueba la base de datos al reservar, antes de llamar a la API. */
export const POST = (request: Request) =>
  withAccount(
    request,
    async (ownerId) => {
      const { ai } = cloudConfig();
      if (!ai) return reply({ error: 'unavailable' }, 503);
      const dependencies = {
        database: serverDatabase(),
        ask: createAsk(ai, fetch),
        report: (error: unknown) => console.error('IA', error),
      };
      return reply(
        await runAi(dependencies, ownerId, await readJson(request, aiRequestSchema, MAX_BYTES)),
      );
    },
    'ai',
  );
