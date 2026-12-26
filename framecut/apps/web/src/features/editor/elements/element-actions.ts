import {
  createMediaClip,
  findClip,
  FLICKS_PER_SECOND,
  snapToFrame,
  stillDuration,
} from '@framecut/core';
import type { Asset, Command, Element, MediaClip } from '@framecut/core';
import type { EditorSession } from '../session/editor-session';
import { createId, MIN_TEXT_ROOM, roomAt } from '../timeline/actions';
import { drawImage, drawingOf } from './drawing';
import { shapeScale } from './shapes';

const documentOf = (session: EditorSession) => session.store.getState().edit.document;

const DEFAULT_SCALE = 0.35;
const ENTRY = { type: 'scale', duration: Math.round(FLICKS_PER_SECOND * 0.35) } as const;

const same = (a: Element | undefined, b: Element) => JSON.stringify(a) === JSON.stringify(b);

/** Lo dibuja, o aprovecha la imagen si el proyecto ya tiene una idéntica. */
async function elementAsset(session: EditorSession, element: Element, name: string) {
  const existing = Object.values(documentOf(session).assets).find(
    (asset) => asset.kind === 'image' && same(asset.element, element),
  );
  if (existing) return existing;
  const drawing = drawingOf(element);
  if (!drawing) return undefined;
  const { file, analysis } = await drawImage(drawing, name);
  const asset = await session.importer.prepare(file, analysis);
  return asset.kind === 'image' ? { ...asset, name, element } : undefined;
}

/**
 * Coloca una imagen por encima del vídeo, en el instante dado. Nunca sustituye a nada: si no cabe en
 * ninguna pista superpuesta, crea otra.
 */
function placeOverlay(
  session: EditorSession,
  asset: Asset,
  time: number,
  look: Partial<Pick<MediaClip, 'transform' | 'animation'>>,
): void {
  const { tracks, settings } = documentOf(session);
  const start = snapToFrame(time, settings.frameRate);
  const [, ...overlays] = tracks.filter((track) => track.kind === 'video');
  const free = overlays.find((track) => !track.locked && roomAt(track, start) >= MIN_TEXT_ROOM);
  const trackId = free?.id ?? createId();
  const duration = Math.min(
    stillDuration(settings.frameRate),
    free ? roomAt(free, start) : Infinity,
  );
  const id = createId();
  const clip: MediaClip = {
    ...createMediaClip({
      id,
      assetId: asset.id,
      start,
      duration,
      sourceIn: 0,
      sourceOut: duration,
      speed: 1,
    }),
    ...look,
  };
  const mergeKey = `overlay-${id}`; // Recurso, pista y clip se deshacen a la vez.
  const run = (command: Command) => session.execute(command, { mergeKey });
  run({ type: 'assets.add', payload: { assets: [asset] } });
  if (!free) run({ type: 'tracks.add', payload: { id: trackId, kind: 'video' } });
  run({ type: 'clips.add', payload: { items: [{ trackId, clip }] } });
  session.closeGesture();
  session.select({ kind: 'clips', ids: [id] });
}

export async function addElement(
  session: EditorSession,
  element: Element,
  name: string,
  time = session.store.getState().playhead,
): Promise<void> {
  const asset = await elementAsset(session, element, name);
  if (!asset) return;
  const scale = element.kind === 'shape' ? shapeScale(element.name) : DEFAULT_SCALE;
  placeOverlay(session, asset, time, {
    transform: { x: 0, y: 0, scale, rotation: 0, opacity: 1 },
    animation: { in: ENTRY, out: null },
  });
}

/** Vuelve a dibujar una forma ya puesta. La imagen anterior se retira si nadie más la usa. */
export async function redrawElement(
  session: EditorSession,
  clipId: string,
  element: Element,
  name: string,
): Promise<void> {
  const asset = await elementAsset(session, element, name);
  const document = documentOf(session);
  const clip = findClip(document, clipId)?.clip;
  if (!asset || clip?.kind !== 'media' || clip.assetId === asset.id) return;
  const previous = clip.assetId;
  const shared = document.tracks.some((track) =>
    track.clips.some(
      (other) => other.id !== clipId && other.kind === 'media' && other.assetId === previous,
    ),
  );
  const mergeKey = `redraw-${createId()}`;
  const run = (command: Command) => session.execute(command, { mergeKey });
  run({ type: 'assets.add', payload: { assets: [asset] } });
  run({ type: 'clips.replaceMedia', payload: { clipId, assetId: asset.id } });
  if (!shared) run({ type: 'assets.remove', payload: { ids: [previous] } });
  session.closeGesture();
}
