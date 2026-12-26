import type { ProjectDocument } from '@framecut/core';
import type { EditorSession } from '../session/editor-session';
import { createId } from '../timeline/actions';

/** Formatos a los que se puede pasar un montaje ya hecho. */
export const REFRAMES = [
  { ratio: '9:16', width: 1080, height: 1920 },
  { ratio: '1:1', width: 1080, height: 1080 },
  { ratio: '16:9', width: 1920, height: 1080 },
] as const;

export type Reframe = (typeof REFRAMES)[number];

export const isFramed = ({ settings }: ProjectDocument, { width, height }: Reframe) =>
  settings.width * height === settings.height * width;

/** Al estrechar la imagen, un texto puede ocupar algo más de ancho que antes: si no, no se leería. */
const TEXT_GAIN = 1.7;

/**
 * Cambia el formato y reencuadra el montaje: los vídeos y las fotos llenan la imagen por el centro y los
 * textos se ajustan al nuevo ancho. Se deshace de una vez.
 */
export function reframe(session: EditorSession, target: Reframe): void {
  const { document } = session.store.getState().edit;
  const { settings, tracks, assets } = document;
  const { width, height } = target;
  // El tamaño de letra es una fracción del alto; lo que hay que conservar es lo que ocupa a lo ancho.
  const narrowing = width / height / (settings.width / settings.height);
  const textScale = narrowing < 1 ? Math.min(1, narrowing * TEXT_GAIN) : 1;
  const mergeKey = `reframe-${createId()}`;
  session.execute({ type: 'project.updateSettings', payload: { width, height } }, { mergeKey });
  for (const clip of tracks.flatMap((track) => (track.locked ? [] : track.clips))) {
    if (clip.kind === 'text') {
      if (textScale === 1) continue;
      const size = clip.text.size * textScale;
      session.execute(
        { type: 'clips.setText', payload: { clipId: clip.id, changes: { size } } },
        { mergeKey },
      );
      continue;
    }
    const asset = assets[clip.assetId];
    // Las formas, las pegatinas y lo que va en pequeño encima de otra cosa se quedan como están.
    const drawn = asset?.kind === 'image' && asset.element && asset.element.kind !== 'slot';
    if (asset?.kind === 'audio' || drawn || clip.transform.scale < 1) continue;
    session.execute(
      { type: 'clips.setFraming', payload: { clipId: clip.id, changes: { fit: 'cover' } } },
      { mergeKey },
    );
  }
  session.closeGesture();
}
