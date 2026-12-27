import 'server-only';
import { CloudError } from '@framecut/cloud';
import { z } from 'zod';
import { NICHE_IDS } from '@/features/automation/ideas';
import { recipeSchema } from '@/features/automation/recipe';
import {
  ALIAS_PATTERN,
  MAX_IMAGE_BYTES,
  OPTIONS,
  POLL_KINDS,
  REPORT_REASONS,
} from '@/features/community/types';
import type {
  Me,
  MyPoll,
  Option,
  PollToVote,
  PostKind,
  Results,
  SharedRecipe,
} from '@/features/community/types';
import { callAsUser } from './projects';

/** Una línea de texto escrita por una persona. Se enseña siempre como texto, nunca como HTML. */
const line = (min: number, max: number) =>
  z
    .string()
    .trim()
    .min(min)
    .max(max)
    .regex(/^\P{Cc}*$/u);

export const optionSchema = z.enum(OPTIONS);

export const joinSchema = z.object({
  alias: z.string().trim().regex(ALIAS_PATTERN),
  acceptRules: z.literal(true),
});

const imageSchema = z.base64().max(Math.ceil(MAX_IMAGE_BYTES / 3) * 4);
const pollBase = { question: line(3, 120), niche: z.enum(NICHE_IDS) };
export const newPollSchema = z.discriminatedUnion('kind', [
  z.object({ ...pollBase, kind: z.literal('titles'), a: line(1, 100), b: line(1, 100) }),
  z.object({ ...pollBase, kind: z.literal('thumbnails'), a: imageSchema, b: imageSchema }),
]);
/** Las dos imágenes en base64 y lo que las acompaña. */
export const MAX_POLL_BYTES = 450 * 1024;

export const newRecipeSchema = z.object({
  name: line(3, 60),
  description: line(3, 200),
  recipe: recipeSchema,
});

export const reportSchema = z.object({
  kind: z.enum(['poll', 'recipe']),
  id: z.uuid(),
  reason: z.enum(REPORT_REASONS),
});

const authorSchema = z.object({ id: z.string(), alias: z.string() });
const meSchema = z.object({
  alias: z.string().nullable(),
  votesNeeded: z.int(),
  postsLeft: z.int(),
  blocked: z.array(authorSchema),
});
const pollShape = {
  id: z.string(),
  kind: z.enum(POLL_KINDS),
  question: z.string(),
  niche: z.string(),
  optionA: z.string().nullable(),
  optionB: z.string().nullable(),
};
const pollToVoteSchema = z.object({ ...pollShape, author: authorSchema });
const votesSchema = z.object({ a: z.int(), b: z.int() });
const myPollSchema = z.object({ ...pollShape, votes: votesSchema, hidden: z.boolean() });
const resultsSchema = votesSchema.extend({ mine: optionSchema.nullable() });
const sharedRecipeSchema = z.object({
  id: z.string(),
  name: z.string(),
  description: z.string(),
  /** Puede venir de una versión con opciones que esta no conoce. */
  recipe: z.unknown(),
  createdAt: z.string(),
  uses: z.int(),
  mine: z.boolean(),
  hidden: z.boolean(),
  author: authorSchema,
});

export const readMe = async (): Promise<Me> => meSchema.parse(await callAsUser('community_me', {}));

export const join = ({ alias, acceptRules }: z.infer<typeof joinSchema>) =>
  callAsUser('community_join', { p_alias: alias, p_accept_rules: acceptRules });

export const pollsToVote = async (niche: string | null): Promise<PollToVote[]> =>
  z.array(pollToVoteSchema).parse(
    await callAsUser('community_polls_to_vote', {
      p_niche: z.enum(NICHE_IDS).nullable().parse(niche),
    }),
  );

export const myPolls = async (): Promise<MyPoll[]> =>
  z.array(myPollSchema).parse(await callAsUser('community_my_polls', {}));

/** Si el voto ya estaba contado, por ejemplo porque se perdió la respuesta, enseña el resultado. */
export async function vote(poll: string, option: Option): Promise<Results> {
  try {
    return resultsSchema.parse(
      await callAsUser('community_vote', { p_poll: poll, p_option: option }),
    );
  } catch (error) {
    if (!(error instanceof CloudError) || error.code !== 'already_voted') throw error;
    return resultsSchema.parse(await callAsUser('community_poll_results', { p_poll: poll }));
  }
}

function isImage(bytes: Buffer): boolean {
  const jpeg = bytes[0] === 0xff && bytes[1] === 0xd8 && bytes[2] === 0xff;
  const webp =
    bytes.toString('latin1', 0, 4) === 'RIFF' && bytes.toString('latin1', 8, 12) === 'WEBP';
  return jpeg || webp;
}

export async function createPoll(poll: z.infer<typeof newPollSchema>): Promise<string> {
  if (poll.kind === 'thumbnails') {
    for (const image of [poll.a, poll.b]) {
      const bytes = Buffer.from(image, 'base64');
      if (bytes.length > MAX_IMAGE_BYTES) throw new CloudError('image_too_large', 413);
      if (!isImage(bytes)) throw new CloudError('invalid_image', 422);
    }
  }
  return z.string().parse(
    await callAsUser('community_create_poll', {
      p_kind: poll.kind,
      p_question: poll.question,
      p_niche: poll.niche,
      p_option_a: poll.a,
      p_option_b: poll.b,
    }),
  );
}

export async function readImage(poll: string, option: Option) {
  const { type, data } = z
    .object({ type: z.enum(['image/jpeg', 'image/webp']), data: z.string() })
    .parse(await callAsUser('community_poll_image', { p_poll: poll, p_option: option }));
  return { type, bytes: new Uint8Array(Buffer.from(data, 'base64')) };
}

/** Las que esta versión no entiende se saltan. `next` pide las siguientes. */
export async function sharedRecipes(
  before: string | null,
): Promise<{ recipes: SharedRecipe[]; next: string | null }> {
  const rows = z.array(sharedRecipeSchema).parse(
    await callAsUser('community_recipe_list', {
      p_before: z.iso.datetime({ offset: true }).nullable().parse(before),
    }),
  );
  const recipes = rows.flatMap((row) => {
    const recipe = recipeSchema.safeParse(row.recipe);
    return recipe.success ? [{ ...row, recipe: recipe.data }] : [];
  });
  // Veinte es lo que da la base de datos cada vez: menos quiere decir que no hay más.
  return { recipes, next: rows.length === 20 ? (rows.at(-1)?.createdAt ?? null) : null };
}

/** El titular y el usuario de sus redes son de quien la comparte: no salen de su dispositivo. */
export const shareRecipe = async ({ name, description, recipe }: z.infer<typeof newRecipeSchema>) =>
  z.string().parse(
    await callAsUser('community_share_recipe', {
      p_name: name,
      p_description: description,
      p_recipe: { ...recipe, title: '', handle: '' },
    }),
  );

export const countUse = (recipe: string) =>
  callAsUser('community_use_recipe', { p_recipe: recipe });

export const report = ({ kind, id, reason }: z.infer<typeof reportSchema>) =>
  callAsUser('community_report', { p_kind: kind, p_post: id, p_reason: reason });

export const removePost = (kind: PostKind, id: string) =>
  callAsUser('community_delete_post', { p_kind: kind, p_post: id });

export const block = (member: string) => callAsUser('community_block', { p_member: member });
export const unblock = (member: string) => callAsUser('community_unblock', { p_member: member });
