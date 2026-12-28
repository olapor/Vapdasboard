import { applyPatches, enablePatches, produceWithPatches } from 'immer';
import type { Patch } from 'immer';
import type { z } from 'zod';
import type { ProjectDocument } from '../project/schema';
import { settleTransitions } from '../timeline/track';
import { commandRegistry } from './registry';
import type { Command, CommandType } from './registry';

enablePatches();

export const HISTORY_LIMIT = 200;

export interface HistoryEntry {
  readonly type: CommandType;
  readonly patches: readonly Patch[];
  readonly inverse: readonly Patch[];
  /** Mientras está presente, el gesto sigue abierto y admite fusionar más comandos. */
  readonly mergeKey?: string;
}

export interface EditState {
  readonly document: ProjectDocument;
  readonly past: readonly HistoryEntry[];
  readonly future: readonly HistoryEntry[];
}

export interface ExecuteOptions {
  /** Los comandos consecutivos con la misma clave forman una sola entrada del historial. */
  mergeKey?: string;
}

export class InvalidCommandError extends Error {
  constructor(
    readonly type: string,
    override readonly cause: unknown,
  ) {
    super(`Comando no válido: ${type}`);
    this.name = 'InvalidCommandError';
  }
}

export function createEditState(document: ProjectDocument): EditState {
  return { document, past: [], future: [] };
}

export function execute(
  state: EditState,
  command: Command,
  { mergeKey }: ExecuteOptions = {},
): EditState {
  // La unión de tipos garantiza que `payload` corresponde a `type`; TypeScript no puede seguir esa
  // correlación a través del índice, y el esquema la comprueba igualmente en ejecución.
  const definition = commandRegistry[command.type] as unknown as {
    payload: z.ZodType;
    apply: (draft: ProjectDocument, payload: unknown) => void;
  };
  const payload = definition.payload.safeParse(command.payload);
  if (!payload.success) throw new InvalidCommandError(command.type, payload.error);

  const [document, patches, inverse] = produceWithPatches(state.document, (draft) => {
    definition.apply(draft as ProjectDocument, payload.data);
    for (const track of draft.tracks) settleTransitions(track, draft.settings.frameRate);
  });
  if (patches.length === 0) return state;

  const previous = state.past.at(-1);
  const merges = mergeKey !== undefined && previous?.mergeKey === mergeKey;
  const entry: HistoryEntry = {
    type: command.type,
    patches: merges ? [...previous.patches, ...patches] : patches,
    inverse: merges ? [...inverse, ...previous.inverse] : inverse,
    ...(mergeKey !== undefined && { mergeKey }),
  };
  const base = merges ? state.past.slice(0, -1) : closeGesture(state).past;
  return { document, past: [...base, entry].slice(-HISTORY_LIMIT), future: [] };
}

/** Cierra el gesto en curso: el siguiente comando creará una entrada nueva. */
export function closeGesture(state: EditState): EditState {
  const last = state.past.at(-1);
  if (last?.mergeKey === undefined) return state;
  const { type, patches, inverse } = last;
  return { ...state, past: [...state.past.slice(0, -1), { type, patches, inverse }] };
}

export function undo(state: EditState): EditState {
  const { past, future } = closeGesture(state);
  const entry = past.at(-1);
  if (!entry) return state;
  return {
    document: applyPatches(state.document, entry.inverse),
    past: past.slice(0, -1),
    future: [entry, ...future],
  };
}

export function redo(state: EditState): EditState {
  const [entry, ...future] = state.future;
  if (!entry) return state;
  return {
    document: applyPatches(state.document, entry.patches),
    past: [...state.past, entry],
    future,
  };
}

export type { Command, CommandType };
