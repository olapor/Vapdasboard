import { z } from 'zod';
import type { NicheId } from '@/features/automation/ideas';
import type { Recipe } from '@/features/automation/recipe';
import type {
  Me,
  MyPoll,
  Option,
  PollKind,
  PollToVote,
  PostKind,
  ReportReason,
  Results,
  SharedRecipe,
} from './types';

export class CommunityError extends Error {
  constructor(readonly code: string) {
    super(code);
    this.name = 'CommunityError';
  }
}

export const codeOf = (error: unknown) =>
  error instanceof CommunityError ? error.code : 'unavailable';

/** El servidor es esta misma aplicación, de la misma versión: su respuesta no se vuelve a validar. */
async function call<T>(path: string, init?: RequestInit): Promise<T> {
  let response: Response;
  try {
    response = await fetch(`/api/comunidad${path}`, { cache: 'no-store', ...init });
  } catch {
    throw new CommunityError('offline');
  }
  const body: unknown = await response.json().catch(() => null);
  if (response.ok) return body as T;
  const known = z.object({ error: z.string() }).safeParse(body);
  throw new CommunityError(known.success ? known.data.error : 'unavailable');
}

const post = <T>(path: string, body: unknown = {}, init?: RequestInit) =>
  call<T>(path, {
    method: 'POST',
    headers: { 'content-type': 'application/json' },
    body: JSON.stringify(body),
    ...init,
  });

export const readMe = () => call<Me>('');
export const join = (alias: string) => post<Me>('', { alias, acceptRules: true });

export const pollsToVote = async (niche: NicheId | undefined) =>
  (await call<{ polls: PollToVote[] }>(`/votaciones${niche ? `?nicho=${niche}` : ''}`)).polls;
export const vote = (id: string, option: Option) =>
  post<Results>(`/votaciones/${id}/voto`, { option });
export const myPolls = async () => (await call<{ polls: MyPoll[] }>('/votaciones/mias')).polls;
export const createPoll = (poll: {
  kind: PollKind;
  question: string;
  niche: NicheId;
  /** Los títulos, o las miniaturas en base64. */
  a: string;
  b: string;
}) => post('/votaciones', poll);
export const imageUrl = (id: string, option: Option) =>
  `/api/comunidad/votaciones/${id}/imagen/${option}`;

export const sharedRecipes = (before?: string) =>
  call<{ recipes: SharedRecipe[]; next: string | null }>(
    `/recetas${before ? `?antes=${encodeURIComponent(before)}` : ''}`,
  );
export const shareRecipe = (name: string, description: string, recipe: Recipe) =>
  post('/recetas', { name, description, recipe: { ...recipe, title: '', handle: '' } });
/** Sigue adelante aunque se cambie de página. */
export const countUse = (id: string) => post(`/recetas/${id}/uso`, {}, { keepalive: true });

export const report = (kind: PostKind, id: string, reason: ReportReason) =>
  post('/denuncias', { kind, id, reason });
export const removePost = (kind: PostKind, id: string) =>
  call(`/${kind === 'poll' ? 'votaciones' : 'recetas'}/${id}`, { method: 'DELETE' });
export const block = (member: string) => post('/bloqueos', { member });
export const unblock = (member: string) => call(`/bloqueos/${member}`, { method: 'DELETE' });
