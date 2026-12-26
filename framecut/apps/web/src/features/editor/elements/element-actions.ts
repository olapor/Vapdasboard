import { findClip, FLICKS_PER_SECOND } from '@framecut/core';
import type { Command, Element } from '@framecut/core';
import type { EditorSession } from '../session/editor-session';
import { createId } from '../timeline/actions';
import { placeAsset } from '../timeline/place-asset';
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

export async function addElement(
  session: EditorSession,
  element: Element,
  name: string,
  time = session.store.getState().playhead,
): Promise<void> {
  const asset = await elementAsset(session, element, name);
  if (!asset) return;
  const scale = element.kind === 'shape' ? shapeScale(element.name) : DEFAULT_SCALE;
  placeAsset(session, asset, time, {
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
