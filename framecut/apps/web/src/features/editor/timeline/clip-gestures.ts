import { clipContent, clipEnd, findClip, trackAccepts } from '@framecut/core';
import type { Clip, Command, ProjectDocument } from '@framecut/core';
import type { EditorSession } from '../session/editor-session';
import { selectedClipIds } from './actions';
import { SNAP_PIXELS, TRACK_PITCH } from './geometry';
import { snapDelta, toFlicks } from './scale';
import { trackPointer } from './track-pointer';

/** Ajusta un desplazamiento al imán, si está activo. */
export function applySnapping(
  session: EditorSession,
  delta: number,
  edges: readonly number[],
  ignored: ReadonlySet<string>,
): number {
  const { snapping, zoom, playhead, edit } = session.store.getState();
  if (!snapping) return delta;
  const targets = [0, playhead];
  for (const track of edit.document.tracks) {
    for (const clip of track.clips) {
      if (!ignored.has(clip.id)) targets.push(clip.start, clipEnd(clip));
    }
  }
  return snapDelta(delta, edges, targets, toFlicks(SNAP_PIXELS, zoom));
}

/** Muestra en cada momento lo que hará el comando y lo aplica al soltar. */
function dragCommand(
  session: EditorSession,
  scroller: HTMLElement,
  event: PointerEvent,
  build: (dx: number, dy: number) => Command,
): void {
  let command: Command | null = null;
  trackPointer(event, {
    scroller,
    onMove: ({ dx, dy }) => {
      command = build(dx, dy);
      session.preview(command);
    },
    onEnd: (committed) => {
      session.preview(null);
      if (committed && command) session.execute(command);
    },
  });
}

/** Mueve la selección en el tiempo y, si todos los clips caben, también de pista. */
export function startMove(session: EditorSession, scroller: HTMLElement, event: PointerEvent) {
  const { document } = session.store.getState().edit;
  const moving = selectedClipIds(session)
    .map((id) => findClip(document, id))
    .filter((found) => found !== undefined)
    .filter(({ track }) => !track.locked);
  if (moving.length === 0) return;
  const ids = new Set(moving.map(({ clip }) => clip.id));
  const edges = moving.flatMap(({ clip }) => [clip.start, clipEnd(clip)]);
  const earliest = Math.min(...edges);

  dragCommand(session, scroller, event, (dx, dy) => {
    const { zoom } = session.store.getState();
    const delta = Math.max(-earliest, applySnapping(session, toFlicks(dx, zoom), edges, ids));
    const offset = trackOffset(document, moving, -Math.round(dy / TRACK_PITCH));
    return {
      type: 'clips.move',
      payload: {
        moves: moving.map(({ clip, track }) => ({
          clipId: clip.id,
          trackId: document.tracks[document.tracks.indexOf(track) + offset]?.id ?? track.id,
          start: clip.start + delta,
        })),
      },
    };
  });
}

/** El mayor cambio de pista, sin pasar del pedido, en el que caben todos los clips. */
function trackOffset(
  document: ProjectDocument,
  moving: readonly { clip: Clip; track: ProjectDocument['tracks'][number] }[],
  wanted: number,
): number {
  const fits = (offset: number) =>
    moving.every(({ clip, track }) => {
      const target = document.tracks[document.tracks.indexOf(track) + offset];
      const content = clipContent(document, clip);
      return target && content && !target.locked && trackAccepts(target.kind, content);
    });
  let offset = wanted;
  while (offset !== 0 && !fits(offset)) offset -= Math.sign(offset);
  return offset;
}

export function startTrim(
  session: EditorSession,
  scroller: HTMLElement,
  event: PointerEvent,
  clip: Clip,
  edge: 'start' | 'end',
) {
  const origin = edge === 'start' ? clip.start : clipEnd(clip);
  const ignored = new Set([clip.id]);
  dragCommand(session, scroller, event, (dx) => {
    const delta = toFlicks(dx, session.store.getState().zoom);
    const time = origin + applySnapping(session, delta, [origin], ignored);
    return { type: 'clips.trim', payload: { clipId: clip.id, edge, time } };
  });
}
