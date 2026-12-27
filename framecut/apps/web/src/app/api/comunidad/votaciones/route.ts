import { readJson, reply, withAccount } from '@/server/api';
import { createPoll, MAX_POLL_BYTES, newPollSchema, pollsToVote } from '@/server/community';

/** Las que quien pregunta puede votar, sin decir cuántos votos llevan. */
export const GET = (request: Request) =>
  withAccount(
    request,
    async () => reply({ polls: await pollsToVote(new URL(request.url).searchParams.get('nicho')) }),
    'accounts',
  );

export const POST = (request: Request) =>
  withAccount(
    request,
    async () =>
      reply({ id: await createPoll(await readJson(request, newPollSchema, MAX_POLL_BYTES)) }, 201),
    'accounts',
  );
