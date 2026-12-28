import {
  clipEnd,
  createTextClip,
  FLICKS_PER_SECOND,
  formatSrt,
  frameDuration,
  snapToFrame,
} from '@framecut/core';
import type { ProjectDocument, Track } from '@framecut/core';
import { download } from '@/ui/download';
import type { EditorSession, Selection } from '../session/editor-session';

/** Lo que dura un subtítulo nuevo si hay sitio. */
const NEW_SECONDS = 2;

/**
 * Pista que se edita en la lista: la del texto seleccionado, la que se haya elegido o, a falta de ambas, la
 * que más textos tiene.
 */
export function captionTrack(
  { tracks }: Pick<ProjectDocument, 'tracks'>,
  selection: Selection | null,
  chosen: string | undefined,
): Track | undefined {
  const texts = tracks.filter(({ kind }) => kind === 'text');
  const selected = selection?.kind === 'clips' ? selection.ids : [];
  return (
    texts.find(({ clips }) => clips.some(({ id }) => selected.includes(id))) ??
    texts.find(({ id }) => id === chosen) ??
    texts.toSorted((a, b) => b.clips.length - a.clips.length)[0]
  );
}

/** Primer hueco desde un instante. Si cae dentro de un texto, se empieza donde este acaba. */
export function captionSlot(
  clips: Track['clips'],
  time: number,
  frame: number,
  wanted: number,
): { start: number; duration: number } {
  let start = time;
  for (const clip of clips) {
    if (clipEnd(clip) <= start) continue;
    if (clip.start - start >= frame) {
      return { start, duration: Math.min(wanted, clip.start - start) };
    }
    start = clipEnd(clip);
  }
  return { start, duration: wanted };
}

/** Añade un subtítulo vacío y devuelve su identificador. */
export function addCaption(session: EditorSession, track: Track | undefined): string {
  const { edit, playhead } = session.store.getState();
  const { frameRate } = edit.document.settings;
  const id = crypto.randomUUID();
  const trackId = track?.id ?? crypto.randomUUID();
  const mergeKey = `caption-${id}`; // Pista y clip se deshacen a la vez.
  if (!track) {
    session.execute({ type: 'tracks.add', payload: { id: trackId, kind: 'text' } }, { mergeKey });
  }
  const slot = captionSlot(
    track?.clips ?? [],
    playhead,
    frameDuration(frameRate),
    snapToFrame(NEW_SECONDS * FLICKS_PER_SECOND, frameRate),
  );
  const clip = createTextClip({ id, ...slot, preset: 'subtitle', content: '' });
  session.execute({ type: 'clips.add', payload: { items: [{ trackId, clip }] } }, { mergeKey });
  session.closeGesture();
  return id;
}

export function exportCaptions(session: EditorSession, track: Track): void {
  const { name } = session.store.getState().edit.document;
  // Con marca de orden de bytes: sin ella, muchos reproductores de escritorio estropean los acentos.
  const file = new Blob(['\uFEFF', formatSrt(track)], { type: 'application/x-subrip' });
  download(file, `${name.replaceAll(/[\\/:*?"<>|]/g, '-')}.srt`);
}
