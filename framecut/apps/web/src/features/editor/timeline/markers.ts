import type { EditorSession } from '../session/editor-session';

/** Pone un marcador en el cabezal o quita el que haya. */
export function toggleMarker(session: EditorSession): void {
  const { edit, playhead } = session.store.getState();
  const marked = !edit.document.markers.includes(playhead);
  session.execute({ type: 'markers.set', payload: { time: playhead, marked } });
}

/** Lleva el cabezal al siguiente marcador. Tras el último, vuelve al primero. */
export function seekToNextMarker(session: EditorSession): void {
  const { edit, playhead } = session.store.getState();
  const { markers } = edit.document;
  const next = markers.find((time) => time > playhead) ?? markers[0];
  if (next !== undefined) session.seek(next);
}
