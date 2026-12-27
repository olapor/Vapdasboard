import { readJson, reply, withAccount } from '@/server/api';
import { newRecipeSchema, sharedRecipes, shareRecipe } from '@/server/community';

export const GET = (request: Request) =>
  withAccount(
    request,
    async () => reply(await sharedRecipes(new URL(request.url).searchParams.get('antes'))),
    'accounts',
  );

export const POST = (request: Request) =>
  withAccount(
    request,
    async () => reply({ id: await shareRecipe(await readJson(request, newRecipeSchema)) }, 201),
    'accounts',
  );
