import { clipEnd, initialTiming, snapToFrame, trackAccepts } from '@framecut/core';
import type { Command } from '@framecut/core';
import type { DragEvent } from 'react';
import type { EditorSession } from '../session/editor-session';
import { useSession } from '../session/session-context';
import { addClipCommand, createId, defaultTrack } from './actions';
import { applySnapping } from './clip-gestures';
import { xToTime } from './geometry';

const PREVIEW_ID = 'vista-previa';

/** Recursos arrastrados desde la biblioteca. Muestra dónde y cómo quedarán antes de soltarlos. */
export function useAssetDrop(headerWidth: number) {
  const session = useSession();
  return {
    onDragOver: (event: DragEvent<HTMLElement>) => {
      const command = commandAt(session, event, headerWidth, PREVIEW_ID);
      if (!command) return;
      event.preventDefault();
      event.dataTransfer.dropEffect = 'copy';
      session.preview(command);
    },
    onDragLeave: (event: DragEvent<HTMLElement>) => {
      if (!event.currentTarget.contains(event.relatedTarget as Node | null)) session.preview(null);
    },
    onDrop: (event: DragEvent<HTMLElement>) => {
      const id = createId();
      const command = commandAt(session, event, headerWidth, id);
      session.preview(null);
      session.setDraggedAsset(null);
      if (!command) return;
      event.preventDefault();
      session.execute(command);
      session.select({ kind: 'clips', ids: [id] });
    },
  };
}

function commandAt(
  session: EditorSession,
  event: DragEvent<HTMLElement>,
  headerWidth: number,
  clipId: string,
): Command | null {
  const { draggedAssetId, edit, zoom } = session.store.getState();
  const { document } = edit;
  const asset = draggedAssetId ? document.assets[draggedAssetId] : undefined;
  if (!asset) return null;

  const row = event.target instanceof Element && event.target.closest('[data-track-id]');
  const hovered = document.tracks.find((t) => row && t.id === row.getAttribute('data-track-id'));
  // Sobre una pista que no lo admite, se ofrece la más adecuada en vez de no hacer nada.
  const track =
    hovered && !hovered.locked && trackAccepts(hovered.kind, asset.kind)
      ? hovered
      : defaultTrack(document, asset);
  if (!track) return null;

  const scroller = event.currentTarget;
  const x = event.clientX - scroller.getBoundingClientRect().left - headerWidth;
  const time = xToTime(x + scroller.scrollLeft, zoom);
  const timing = initialTiming(asset, time, document.settings.frameRate);
  const delta = applySnapping(session, 0, [timing.start, clipEnd(timing)], new Set());
  const start = Math.max(0, snapToFrame(timing.start + delta, document.settings.frameRate));
  return addClipCommand(document, asset, track.id, start, clipId);
}
