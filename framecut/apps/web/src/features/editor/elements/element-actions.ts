import { FLICKS_PER_SECOND } from '@framecut/core';
import type { Element } from '@framecut/core';
import type { EditorSession } from '../session/editor-session';
import { placeAsset } from '../timeline/place-asset';
import { replaceMedia } from '../timeline/replace-media';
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

/** Vuelve a dibujar una forma ya puesta. */
export async function redrawElement(
  session: EditorSession,
  clipId: string,
  element: Element,
  name: string,
): Promise<void> {
  const asset = await elementAsset(session, element, name);
  if (asset) replaceMedia(session, clipId, asset);
}
