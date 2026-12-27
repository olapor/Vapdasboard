import type { Recipe } from '@/features/automation/recipe';

export const REPORT_REASONS = [
  'spam',
  'disrespect',
  'personal-data',
  'minors',
  'copied',
  'other',
] as const;
export type ReportReason = (typeof REPORT_REASONS)[number];

export const POLL_KINDS = ['titles', 'thumbnails'] as const;
export type PollKind = (typeof POLL_KINDS)[number];

export const OPTIONS = ['a', 'b'] as const;
export type Option = (typeof OPTIONS)[number];

export type PostKind = 'poll' | 'recipe';

export const ALIAS_PATTERN = /^[A-Za-z0-9][A-Za-z0-9._-]{2,23}$/;
/** Lo que puede ocupar cada miniatura. La base de datos comprueba lo mismo. */
export const MAX_IMAGE_BYTES = 150 * 1024;

/** `id` es el público, que solo sirve para bloquear. El de la cuenta no sale del servidor. */
export interface Author {
  id: string;
  alias: string;
}

export interface Me {
  /** Falta si todavía no se ha unido. */
  alias: string | null;
  /** Votos que faltan para poder publicar una votación. */
  votesNeeded: number;
  postsLeft: number;
  blocked: Author[];
}

export interface Poll {
  id: string;
  kind: PollKind;
  question: string;
  niche: string;
  /** Los títulos. En las de miniaturas no hay. */
  optionA: string | null;
  optionB: string | null;
}

export interface PollToVote extends Poll {
  author: Author;
}

export interface Votes {
  a: number;
  b: number;
}

export interface Results extends Votes {
  mine: Option | null;
}

export interface MyPoll extends Poll {
  votes: Votes;
  /** Oculta por denuncias, a la espera de revisión. */
  hidden: boolean;
}

export interface SharedRecipe {
  id: string;
  name: string;
  description: string;
  recipe: Recipe;
  createdAt: string;
  uses: number;
  mine: boolean;
  hidden: boolean;
  author: Author;
}
