import { FLICKS_PER_SECOND, projectDuration } from '@framecut/core';
import type { EditorSession } from '../session/editor-session';
import { placeAsset } from '../timeline/place-asset';
import { downloadSound, MUSIC } from './catalog';
import type { SoundId } from './catalog';

/** Con menos, no merece la pena ajustar la música al vídeo. */
const SHORTEST_MUSIC = 3 * FLICKS_PER_SECOND;
const ENDING = 1.5 * FLICKS_PER_SECOND;

/** Pone un sonido incluido. Una música más larga que el vídeo termina con él, bajando poco a poco. */
export async function addSound(
  session: EditorSession,
  id: SoundId,
  name: string,
  time = session.store.getState().playhead,
): Promise<void> {
  const file = await downloadSound(id, name);
  const { assets } = session.store.getState().edit.document;
  const existing = Object.values(assets).find(
    (asset) => asset.kind === 'audio' && asset.name === file.name && asset.bytes === file.size,
  );
  const asset = existing ?? (await session.importer.prepare(file));
  if (asset.kind !== 'audio') return;
  const left = projectDuration(session.store.getState().edit.document) - time;
  const isMusic = MUSIC.some((music) => music.id === id);
  const fits = isMusic && left >= SHORTEST_MUSIC && left < asset.duration;
  placeAsset(
    session,
    asset,
    time,
    fits ? { duration: left, audio: { volume: 1, fadeIn: 0, fadeOut: ENDING } } : {},
  );
}
