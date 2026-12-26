import {
  clipEnd,
  createMediaClip,
  createTextClip,
  FLICKS_PER_SECOND,
  findClip,
  frameDuration,
  initialTiming,
  projectDuration,
  snapToFrame,
  stillDuration,
  trackAccepts,
} from '@framecut/core';
import type {
  Asset,
  Clip,
  Command,
  ProjectDocument,
  TextPreset,
  Track,
  TrackKind,
  TransitionType,
} from '@framecut/core';
import type { EditorSession } from '../session/editor-session';

export const createId = () => crypto.randomUUID();

export function selectedClipIds(session: EditorSession): string[] {
  const { selection, edit } = session.store.getState();
  if (selection?.kind !== 'clips') return [];
  // Deshacer puede haber retirado alguno.
  return selection.ids.filter((id) => findClip(edit.document, id));
}

/** Clip del que sale la transición seleccionada, si sigue existiendo. */
export function selectedTransition(session: EditorSession): string | undefined {
  const { selection, edit } = session.store.getState();
  if (selection?.kind !== 'transition') return undefined;
  const { from } = selection;
  return edit.document.tracks.some((track) => track.transitions.some((item) => item.from === from))
    ? from
    : undefined;
}

const documentOf = (session: EditorSession) => session.store.getState().edit.document;

/** Pista por defecto para un recurso: la libre más cercana al centro de la timeline. */
export function defaultTrack(document: ProjectDocument, asset: Asset) {
  const candidates = document.tracks.filter(
    (track) => !track.locked && trackAccepts(track.kind, asset.kind),
  );
  return asset.kind === 'audio' ? candidates.at(-1) : candidates[0];
}

export function addClipCommand(
  document: ProjectDocument,
  asset: Asset,
  trackId: string,
  start: number,
  clipId: string,
): Extract<Command, { type: 'clips.add' }> {
  const timing = initialTiming(asset, start, document.settings.frameRate);
  return {
    type: 'clips.add',
    payload: {
      items: [{ trackId, clip: createMediaClip({ id: clipId, assetId: asset.id, ...timing }) }],
    },
  };
}

/** Coloca un recurso detrás del último clip de su pista. Crea la pista si no hay ninguna libre. */
export function appendAsset(session: EditorSession, asset: Asset): void {
  const clipId = createId();
  const mergeKey = `append-${clipId}`; // Pista y clip se deshacen a la vez.
  if (!defaultTrack(documentOf(session), asset)) {
    const kind: TrackKind = asset.kind === 'audio' ? 'audio' : 'video';
    session.execute({ type: 'tracks.add', payload: { id: createId(), kind } }, { mergeKey });
  }
  const document = documentOf(session);
  const track = defaultTrack(document, asset);
  if (!track) return;
  const last = track.clips.at(-1);
  const start = last ? clipEnd(last) : 0;
  session.execute(addClipCommand(document, asset, track.id, start, clipId), { mergeKey });
  session.closeGesture();
  session.select({ kind: 'clips', ids: [clipId] });
  session.seek(start);
}

/** Un texto más corto que esto no daría tiempo a leerlo. */
export const MIN_TEXT_ROOM = FLICKS_PER_SECOND;

/** Espacio libre de una pista a partir de un instante. */
export function roomAt(track: Track, time: number): number {
  const next = track.clips.find((clip) => clipEnd(clip) > time);
  return next ? Math.max(0, next.start - time) : Infinity;
}

/**
 * Coloca un texto en el cabezal, o en el instante indicado. Nunca sustituye a otro: si no hay sitio en ninguna pista de texto,
 * crea una encima.
 */
export function addText(
  session: EditorSession,
  preset: TextPreset,
  content: string,
  time = session.store.getState().playhead,
): void {
  const { tracks, settings } = documentOf(session);
  const start = snapToFrame(time, settings.frameRate);
  const free = tracks.find(
    (track) => track.kind === 'text' && !track.locked && roomAt(track, start) >= MIN_TEXT_ROOM,
  );
  const id = createId();
  const trackId = free?.id ?? createId();
  const mergeKey = `text-${id}`; // Pista y clip se deshacen a la vez.
  if (!free) {
    session.execute({ type: 'tracks.add', payload: { id: trackId, kind: 'text' } }, { mergeKey });
  }
  const room = free ? roomAt(free, start) : Infinity;
  const duration = Math.min(stillDuration(settings.frameRate), room);
  const clip = createTextClip({ id, start, duration, preset, content });
  session.execute({ type: 'clips.add', payload: { items: [{ trackId, clip }] } }, { mergeKey });
  session.closeGesture();
  session.select({ kind: 'clips', ids: [id] });
}

export function addTransition(session: EditorSession, from: string, type: TransitionType): void {
  session.execute({
    type: 'transitions.set',
    payload: { from, type, duration: FLICKS_PER_SECOND },
  });
  session.select({ kind: 'transition', from });
}

export function removeTransition(session: EditorSession, from: string): void {
  session.execute({ type: 'transitions.remove', payload: { from } });
  session.select(null);
}

/** Clips que se dividirían: los seleccionados o, si no hay selección, todos los que cruza el cabezal. */
export function crossingClips(session: EditorSession): Clip[] {
  const { playhead } = session.store.getState();
  const selected = selectedClipIds(session);
  const crossing = documentOf(session)
    .tracks.filter((track) => !track.locked)
    .flatMap((track) => track.clips)
    .filter((clip) => clip.start < playhead && clipEnd(clip) > playhead);
  return crossing.filter((clip) => selected.length === 0 || selected.includes(clip.id));
}

export function splitAtPlayhead(session: EditorSession): void {
  const { playhead } = session.store.getState();
  const targets = crossingClips(session);
  if (targets.length === 0) return;
  session.execute({
    type: 'clips.split',
    payload: {
      time: playhead,
      splits: targets.map((clip) => ({ clipId: clip.id, newId: createId() })),
    },
  });
}

/** Recorta hasta el cabezal los clips que cruza y cierra el hueco. */
export function trimToPlayhead(session: EditorSession, edge: 'start' | 'end'): void {
  const { playhead } = session.store.getState();
  const targets = crossingClips(session);
  if (targets.length === 0) return;
  const mergeKey = `trim-${createId()}`;
  for (const { id: clipId } of targets) {
    const payload = { clipId, edge, time: playhead };
    session.execute({ type: 'clips.trimRipple', payload }, { mergeKey });
  }
  session.closeGesture();
  // Lo que estaba bajo el cabezal pasa al principio del clip: se le sigue.
  if (edge === 'start') session.seek(Math.max(...targets.map((clip) => clip.start)));
}

export function removeSelected(session: EditorSession, ripple: boolean): void {
  const transition = selectedTransition(session);
  if (transition) {
    removeTransition(session, transition);
    return;
  }
  const clipIds = selectedClipIds(session);
  if (clipIds.length === 0) return;
  session.execute({ type: 'clips.remove', payload: { clipIds, ripple } });
  session.select(null);
}

export function selectAllClips(session: EditorSession): void {
  const ids = documentOf(session).tracks.flatMap((track) => track.clips.map((clip) => clip.id));
  session.select(ids.length > 0 ? { kind: 'clips', ids } : null);
}

/** Desplaza la selección un número de fotogramas. */
export function nudgeSelected(session: EditorSession, frames: number): void {
  const document = documentOf(session);
  const found = selectedClipIds(session)
    .map((id) => findClip(document, id))
    .filter((item) => item !== undefined);
  if (found.length === 0) return;
  const delta = Math.max(
    frames * frameDuration(document.settings.frameRate),
    -Math.min(...found.map(({ clip }) => clip.start)),
  );
  session.execute({
    type: 'clips.move',
    payload: {
      moves: found.map(({ clip, track }) => ({
        clipId: clip.id,
        trackId: track.id,
        start: clip.start + delta,
      })),
    },
  });
}

export function stepPlayhead(session: EditorSession, frames: number): void {
  session.playback.pause(); // Ir de uno en uno solo tiene sentido parado.
  const { playhead } = session.store.getState();
  const { frameRate } = documentOf(session).settings;
  session.seek(playhead + frames * frameDuration(frameRate));
}

export function stepPlayheadSeconds(session: EditorSession, seconds: number): void {
  const { playhead } = session.store.getState();
  session.seek(playhead + seconds * FLICKS_PER_SECOND);
}

export function seekToEnd(session: EditorSession): void {
  session.seek(projectDuration(documentOf(session)));
}
