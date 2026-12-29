import {
  clipContent,
  clipEnd,
  coverDuration,
  createMediaClip,
  findClip,
  frameDuration,
  initialTiming,
  snapToFrame,
} from '@framecut/core';
import type {
  Asset,
  Clip,
  ClipLook,
  ProjectDocument,
  Track,
  TrackKind,
  Transition,
} from '@framecut/core';
import type { EditorSession } from '../session/editor-session';
import { createId, selectedClipIds } from './actions';

interface CopiedClip {
  clip: Clip;
  trackId: string;
  kind: TrackKind;
}

interface Clipboard {
  items: CopiedClip[];
  assets: Asset[];
  transitions: Transition[];
}

/** Vive mientras esté abierta la aplicación: también sirve para pegar en otro proyecto. */
let clipboard: Clipboard | undefined;
let look: ClipLook | undefined;

export const canPaste = () => clipboard !== undefined;
export const canPasteLook = () => look !== undefined;

const documentOf = (session: EditorSession) => session.store.getState().edit.document;

function collect(session: EditorSession): Clipboard | undefined {
  const document = documentOf(session);
  const ids = new Set(selectedClipIds(session));
  const items = document.tracks.flatMap((track) =>
    track.clips
      .filter((clip) => ids.has(clip.id))
      .map((clip) => ({ clip, trackId: track.id, kind: track.kind })),
  );
  if (items.length === 0) return undefined;
  const used = new Set(items.flatMap(({ clip }) => (clip.kind === 'media' ? [clip.assetId] : [])));
  return {
    items,
    assets: Object.values(document.assets).filter((asset) => used.has(asset.id)),
    transitions: document.tracks.flatMap((track) =>
      track.transitions.filter(({ from, to }) => ids.has(from) && ids.has(to)),
    ),
  };
}

export function copySelected(session: EditorSession): boolean {
  const copied = collect(session);
  if (copied) clipboard = copied;
  return copied !== undefined;
}

export function cutSelected(session: EditorSession): boolean {
  if (!copySelected(session)) return false;
  session.execute({
    type: 'clips.remove',
    payload: { clipIds: selectedClipIds(session), ripple: false },
  });
  session.select(null);
  return true;
}

export function pasteAtPlayhead(session: EditorSession): boolean {
  if (!clipboard) return false;
  insert(session, clipboard, session.store.getState().playhead);
  return true;
}

/** Las copias quedan justo detrás del original. */
export function duplicateSelected(session: EditorSession): boolean {
  const copied = collect(session);
  if (!copied) return false;
  insert(session, copied, Math.max(...copied.items.map(({ clip }) => clipEnd(clip))));
  return true;
}

function insert(session: EditorSession, { items, assets, transitions }: Clipboard, at: number) {
  const mergeKey = `paste-${createId()}`; // Todo se deshace de una vez.
  const origin = Math.min(...items.map(({ clip }) => clip.start));
  const ids = new Map(items.map(({ clip }) => [clip.id, createId()]));
  if (assets.length > 0) session.execute({ type: 'assets.add', payload: { assets } }, { mergeKey });

  const placements: { trackId: string; clip: Clip }[] = [];
  for (const trackId of new Set(items.map((item) => item.trackId))) {
    const group = items.filter((item) => item.trackId === trackId);
    const kind = group[0]?.kind ?? 'video';
    const clips = group.map(({ clip }) =>
      relocate(documentOf(session), clip, clip.start - origin + at, ids.get(clip.id) ?? createId()),
    );
    const taken = new Set(placements.map((item) => item.trackId));
    let target = freeTrack(documentOf(session), kind, trackId, clips, taken)?.id;
    if (!target) {
      target = createId();
      session.execute({ type: 'tracks.add', payload: { id: target, kind } }, { mergeKey });
    }
    for (const clip of clips) placements.push({ trackId: target, clip });
  }
  session.execute({ type: 'clips.add', payload: { items: placements } }, { mergeKey });
  for (const { from, type, duration } of transitions) {
    const id = ids.get(from);
    if (!id) continue;
    session.execute(
      { type: 'transitions.set', payload: { from: id, type, duration } },
      { mergeKey },
    );
  }
  session.closeGesture();
  session.select({ kind: 'clips', ids: placements.map(({ clip }) => clip.id) });
  // Pegar otra vez continúa detrás.
  session.seek(Math.max(...placements.map(({ clip }) => clipEnd(clip))));
}

/** Copia del clip en otro sitio, ajustada a los fotogramas del proyecto de destino. */
function relocate(document: ProjectDocument, clip: Clip, start: number, id: string): Clip {
  const rate = document.settings.frameRate;
  const from = snapToFrame(start, rate);
  const duration = Math.max(frameDuration(rate), snapToFrame(start + clip.duration, rate) - from);
  const moved = { ...clip, id, start: from, duration };
  return moved.kind === 'media'
    ? { ...moved, sourceOut: coverDuration(moved, document.assets[moved.assetId]) }
    : moved;
}

/** La pista de origen si tiene sitio y, si no, la primera que lo tenga. Pegar nunca sustituye nada. */
export function freeTrack(
  document: ProjectDocument,
  kind: TrackKind,
  preferred: string,
  clips: readonly Clip[],
  taken: ReadonlySet<string> = new Set(),
): Track | undefined {
  const free = document.tracks.filter(
    (track) =>
      track.kind === kind &&
      !track.locked &&
      !taken.has(track.id) &&
      !track.clips.some((other) =>
        clips.some((clip) => clip.start < clipEnd(other) && clipEnd(clip) > other.start),
      ),
  );
  return free.find((track) => track.id === preferred) ?? free[0];
}

/** Coloca un recurso sin pisar nada y devuelve dónde acaba. */
export function insertAsset(
  session: EditorSession,
  asset: Asset,
  time: number,
  preferred = '',
): number {
  const { settings } = documentOf(session);
  const timing = initialTiming(asset, snapToFrame(time, settings.frameRate), settings.frameRate);
  const clip = createMediaClip({ id: createId(), assetId: asset.id, ...timing });
  const kind: TrackKind = asset.kind === 'audio' ? 'audio' : 'video';
  const mergeKey = `insert-${clip.id}`;
  let trackId = freeTrack(documentOf(session), kind, preferred, [clip])?.id;
  if (!trackId) {
    trackId = createId();
    session.execute({ type: 'tracks.add', payload: { id: trackId, kind } }, { mergeKey });
  }
  session.execute({ type: 'clips.add', payload: { items: [{ trackId, clip }] } }, { mergeKey });
  session.closeGesture();
  return clipEnd(clip);
}

export function copyLook(session: EditorSession): boolean {
  const [id] = selectedClipIds(session);
  const clip = id && findClip(documentOf(session), id)?.clip;
  if (!clip || clipContent(documentOf(session), clip) === 'audio') return false;
  const { transform, color, curves, blend, effects } = clip;
  look = { transform, color, curves, blend, effects, lut: clip.lut ?? null };
  if (clip.kind === 'text') {
    // Se pega el estilo, no lo que dice.
    const style: Partial<typeof clip.text> = { ...clip.text };
    delete style.content;
    look.text = style as NonNullable<ClipLook['text']>;
    look.animation = clip.animation;
    look.highlight = clip.highlight ?? null;
  } else {
    look.framing = clip.framing;
    look.chroma = clip.chroma;
  }
  return true;
}

export function pasteLook(session: EditorSession): boolean {
  const clipIds = selectedClipIds(session);
  if (!look || clipIds.length === 0) return false;
  session.execute({ type: 'clips.applyLook', payload: { clipIds, look } });
  return true;
}
