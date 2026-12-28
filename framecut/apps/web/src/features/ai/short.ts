import {
  createEditState,
  duplicateProject,
  excerpt,
  execute,
  MAX_NAME_LENGTH,
  projectDuration,
  secondsToFlicks,
} from '@framecut/core';
import type { CreationContext, ProjectDocument } from '@framecut/core';
import { isFramed, reframeCommands, REFRAMES } from '@/features/editor/preview/reframe';
import type { Segment } from './captions';

const VERTICAL = REFRAMES[0];
/** Aire antes y después de la voz, si no hay otra frase ahí. */
const LEAD = secondsToFlicks(0.2);
const TAIL = secondsToFlicks(0.4);

export interface Range {
  start: number;
  end: number;
}

/** De qué instante a cuál va un momento, con un respiro que no llega a las frases de al lado. */
export function rangeOf(
  segments: readonly Segment[],
  first: number,
  last: number,
): Range | undefined {
  const [from, to] = [segments[first], segments[last]];
  if (!from || !to || last < first) return undefined;
  return {
    start: Math.max(segments[first - 1]?.end ?? 0, from.start - LEAD),
    end: Math.min(segments[last + 1]?.start ?? Infinity, to.end + TAIL),
  };
}

/** Proyecto nuevo y vertical con ese tramo. `undefined` si en el proyecto ya no hay nada ahí. */
export function createShort(
  source: ProjectDocument,
  range: Range,
  name: string,
  context: CreationContext,
): ProjectDocument | undefined {
  const end = Math.min(range.end, projectDuration(source));
  if (end <= range.start) return undefined;
  const part = excerpt(source, range.start, end);
  if (projectDuration(part) === 0) return undefined;
  const locked = new Set(part.tracks.filter((track) => track.locked).map(({ id }) => id));
  // Una pista bloqueada tampoco se reencuadraría. Aquí es una copia: se vuelve a bloquear al final.
  const open = {
    ...part,
    tracks: part.tracks.map((track) => ({ ...track, locked: false })),
  };
  const commands = isFramed(open, VERTICAL) ? [] : reframeCommands(open, VERTICAL);
  const { document } = commands.reduce(
    (state, command) => execute(state, command),
    createEditState(open),
  );
  const tracks = document.tracks.map((track) => ({ ...track, locked: locked.has(track.id) }));
  return duplicateProject({ ...document, tracks }, name.slice(0, MAX_NAME_LENGTH), context);
}
