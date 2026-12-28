import { createMediaClip, initialTiming, snapToFrame, trackAccepts } from '@framecut/core';
import type { Asset, Command, MediaClip } from '@framecut/core';
import type { EditorSession } from '../session/editor-session';
import { createId, MIN_TEXT_ROOM, roomAt } from './actions';

interface Placement extends Partial<Pick<MediaClip, 'transform' | 'animation' | 'audio'>> {
  /** Si es más corta que el recurso, se usa solo su principio. */
  duration?: number;
}

/**
 * Coloca en un instante algo que acompaña al vídeo: una imagen por encima o un sonido. Nunca sustituye
 * a nada: si no cabe en ninguna pista, crea otra. Todo se deshace en un paso.
 */
export function placeAsset(
  session: EditorSession,
  asset: Asset,
  time: number,
  { duration: wanted, ...look }: Placement = {},
): void {
  const { tracks, settings } = session.store.getState().edit.document;
  const start = snapToFrame(time, settings.frameRate);
  const whole = initialTiming(asset, start, settings.frameRate).duration;
  const length = Math.min(whole, wanted ?? whole);
  const kind = asset.kind === 'audio' ? 'audio' : 'video';
  // Una imagen puede acortarse para caber; un sonido se cortaría a medias.
  const enough = asset.kind === 'image' ? MIN_TEXT_ROOM : length;
  const free = tracks
    .filter((track) => trackAccepts(track.kind, asset.kind))
    // La primera pista de vídeo es la del montaje.
    .slice(kind === 'video' ? 1 : 0)
    .find((track) => !track.locked && roomAt(track, start) >= enough);
  const trackId = free?.id ?? createId();
  const duration = Math.min(length, free ? roomAt(free, start) : Infinity);
  const id = createId();
  const timing = { start, duration, sourceIn: 0, sourceOut: duration, speed: 1 };
  const clip: MediaClip = { ...createMediaClip({ id, assetId: asset.id, ...timing }), ...look };
  const mergeKey = `place-${id}`;
  const run = (command: Command) => session.execute(command, { mergeKey });
  run({ type: 'assets.add', payload: { assets: [asset] } });
  if (!free) run({ type: 'tracks.add', payload: { id: trackId, kind } });
  run({ type: 'clips.add', payload: { items: [{ trackId, clip }] } });
  session.closeGesture();
  session.select({ kind: 'clips', ids: [id] });
}
