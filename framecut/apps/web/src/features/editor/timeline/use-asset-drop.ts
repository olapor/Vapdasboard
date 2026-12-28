import { clipEnd, initialTiming, snapToFrame, trackAccepts } from '@framecut/core';
import type { Command } from '@framecut/core';
import type { DragEvent } from 'react';
import type { EditorSession } from '../session/editor-session';
import { useSession } from '../session/session-context';
import { addClipCommand, createId, defaultTrack } from './actions';
import { insertAsset } from './clipboard';
import { applySnapping } from './clip-gestures';
import { xToTime } from './geometry';

const PREVIEW_ID = 'vista-previa';

/** Recursos arrastrados desde la biblioteca. Muestra dónde y cómo quedarán antes de soltarlos. */
export function useAssetDrop(headerWidth: number) {
  const session = useSession();
  return {
    onDragOver: (event: DragEvent<HTMLElement>) => {
      if (session.store.getState().libraryDrop) {
        event.preventDefault();
        event.dataTransfer.dropEffect = 'copy';
        return;
      }
      const command = commandAt(session, event, headerWidth, PREVIEW_ID);
      if (!session.store.getState().draggedAssetId) return;
      event.preventDefault();
      event.dataTransfer.dropEffect = 'copy';
      session.preview(command);
    },
    onDragLeave: (event: DragEvent<HTMLElement>) => {
      if (!event.currentTarget.contains(event.relatedTarget as Node | null)) session.preview(null);
    },
    onDrop: (event: DragEvent<HTMLElement>) => {
      const { draggedAssetId, libraryDrop, edit } = session.store.getState();
      if (libraryDrop) {
        event.preventDefault();
        session.setLibraryDrop(null);
        const clip = event.target instanceof Element && event.target.closest('[data-clip-id]');
        const { time } = pointAt(session, event, headerWidth);
        libraryDrop({ time, clipId: (clip && clip.getAttribute('data-clip-id')) || undefined });
        return;
      }
      const asset = draggedAssetId ? edit.document.assets[draggedAssetId] : undefined;
      if (event.dataTransfer.files.length > 0) {
        // Archivos del dispositivo: van a donde se sueltan, además de a la biblioteca.
        event.preventDefault();
        event.nativeEvent.stopPropagation();
        importAt(session, [...event.dataTransfer.files], pointAt(session, event, headerWidth));
        return;
      }
      const id = createId();
      const command = commandAt(session, event, headerWidth, id);
      session.preview(null);
      session.setDraggedAsset(null);
      if (!asset) return;
      event.preventDefault();
      if (!command) {
        // Ninguna pista lo admite: se crea una.
        insertAsset(session, asset, pointAt(session, event, headerWidth).time);
        return;
      }
      session.execute(command);
      session.select({ kind: 'clips', ids: [id] });
    },
  };
}

interface DropPoint {
  time: number;
  trackId: string | undefined;
}

function pointAt(
  session: EditorSession,
  event: DragEvent<HTMLElement>,
  headerWidth: number,
): DropPoint {
  const row = event.target instanceof Element && event.target.closest('[data-track-id]');
  const scroller = event.currentTarget;
  const x = event.clientX - scroller.getBoundingClientRect().left - headerWidth;
  return {
    time: xToTime(x + scroller.scrollLeft, session.store.getState().zoom),
    trackId: (row && row.getAttribute('data-track-id')) || undefined,
  };
}

/** Coloca cada archivo según termina de importarse, uno detrás de otro. */
function importAt(session: EditorSession, files: File[], { time, trackId }: DropPoint): void {
  let next = time;
  void session.importer.add(files, (asset) => {
    next = insertAsset(session, asset, next, trackId);
  });
}

function commandAt(
  session: EditorSession,
  event: DragEvent<HTMLElement>,
  headerWidth: number,
  clipId: string,
): Command | null {
  const { draggedAssetId, edit } = session.store.getState();
  const { document } = edit;
  const asset = draggedAssetId ? document.assets[draggedAssetId] : undefined;
  if (!asset) return null;

  const { time, trackId } = pointAt(session, event, headerWidth);
  const hovered = document.tracks.find((candidate) => candidate.id === trackId);
  // Sobre una pista que no lo admite, se ofrece la más adecuada en vez de no hacer nada.
  const track =
    hovered && !hovered.locked && trackAccepts(hovered.kind, asset.kind)
      ? hovered
      : defaultTrack(document, asset);
  if (!track) return null;

  const timing = initialTiming(asset, time, document.settings.frameRate);
  const delta = applySnapping(session, 0, [timing.start, clipEnd(timing)], new Set());
  const start = Math.max(0, snapToFrame(timing.start + delta, document.settings.frameRate));
  return addClipCommand(document, asset, track.id, start, clipId);
}
