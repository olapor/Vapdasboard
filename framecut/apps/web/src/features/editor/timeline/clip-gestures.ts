import { canPlace, clipEnd, findClip } from '@framecut/core';
import type { Clip, Command, ProjectDocument } from '@framecut/core';
import type { EditorSession } from '../session/editor-session';
import { selectedClipIds } from './actions';
import { RULER_HEIGHT, SNAP_PIXELS, TRACK_HEIGHT, TRACK_PITCH, xToTime } from './geometry';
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
  const targets = [0, playhead, ...edit.document.markers];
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
      return target && canPlace(document, clip, target, track);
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

export interface Marquee {
  left: number;
  top: number;
  width: number;
  height: number;
}

/** Selecciona los clips que toque un recuadro. Con Mayús se suman a los que ya había. */
export function startMarquee(
  session: EditorSession,
  scroller: HTMLElement,
  headerWidth: number,
  event: PointerEvent,
  show: (marquee: Marquee | null) => void,
): void {
  const box = scroller.getBoundingClientRect();
  const originX = event.clientX - box.left - headerWidth + scroller.scrollLeft;
  const originY = event.clientY - box.top + scroller.scrollTop;
  const kept = event.shiftKey ? selectedClipIds(session) : [];
  trackPointer(event, {
    scroller,
    onMove: ({ dx, dy }) => {
      const left = Math.max(0, Math.min(originX, originX + dx));
      const top = Math.max(RULER_HEIGHT, Math.min(originY, originY + dy));
      const right = Math.max(originX, originX + dx);
      const bottom = Math.max(originY, originY + dy);
      show({ left, top, width: Math.max(0, right - left), height: Math.max(0, bottom - top) });
      const { edit, zoom } = session.store.getState();
      const [from, to] = [xToTime(left, zoom), xToTime(right, zoom)];
      const inside = edit.document.tracks.toReversed().flatMap((track, row) => {
        const rowTop = RULER_HEIGHT + row * TRACK_PITCH;
        if (rowTop > bottom || rowTop + TRACK_HEIGHT < top) return [];
        return track.clips.filter((clip) => clip.start < to && clipEnd(clip) > from);
      });
      const ids = [...new Set([...kept, ...inside.map((clip) => clip.id)])];
      session.select(ids.length > 0 ? { kind: 'clips', ids } : null);
    },
    onEnd: () => show(null),
  });
}
