import {
  clipEnd,
  duckingCurve,
  findClip,
  findSilences,
  invertRanges,
  normalizedVolume,
  PROPERTY_RANGES,
} from '@framecut/core';
import type { Levels, MediaClip, SilenceOptions, TimeRange } from '@framecut/core';
import { PEAKS_PER_SECOND } from '@framecut/engine';
import type { EditorSession } from '../session/editor-session';
import { createId } from './actions';
import { freeTrack } from './clipboard';

const documentOf = (session: EditorSession) => session.store.getState().edit.document;

async function levelsOf(session: EditorSession, assetId: string): Promise<Levels | undefined> {
  const peaks = await session.media.peaks(assetId);
  return peaks ? { peaks, perSecond: PEAKS_PER_SECOND } : undefined;
}

/** El clip tal como está ahora: leer el sonido lleva un momento y puede haber cambiado. */
function currentClip(session: EditorSession, clipId: string): MediaClip | undefined {
  const clip = findClip(documentOf(session), clipId)?.clip;
  return clip?.kind === 'media' ? clip : undefined;
}

export async function silencesOf(
  session: EditorSession,
  clip: MediaClip,
  options: SilenceOptions,
): Promise<TimeRange[]> {
  const levels = await levelsOf(session, clip.assetId);
  return levels ? findSilences(clip, levels, options) : [];
}

export function removeSilences(session: EditorSession, clipId: string, ranges: TimeRange[]): void {
  session.execute({
    type: 'clips.removeRanges',
    payload: { clipId, ranges, newIds: ranges.map(createId) },
  });
}

export async function normalizeVolume(session: EditorSession, clipId: string): Promise<void> {
  const assetId = currentClip(session, clipId)?.assetId;
  const levels = assetId && (await levelsOf(session, assetId));
  const clip = currentClip(session, clipId);
  if (!levels || !clip) return;
  const volume = normalizedVolume(clip, levels, PROPERTY_RANGES.volume.max);
  if (volume === undefined) return;
  session.execute({
    type: 'clips.setProperties',
    payload: { clipId, time: clip.start, values: { volume } },
  });
}

/** Pasa el sonido a una pista de audio libre, o a una nueva. */
export function detachAudio(session: EditorSession, clipId: string): void {
  const clip = currentClip(session, clipId);
  if (!clip) return;
  const newId = createId();
  const mergeKey = `detach-${newId}`;
  let trackId = freeTrack(documentOf(session), 'audio', '', [clip])?.id;
  if (!trackId) {
    trackId = createId();
    session.execute({ type: 'tracks.add', payload: { id: trackId, kind: 'audio' } }, { mergeKey });
  }
  session.execute({ type: 'clips.detachAudio', payload: { clipId, trackId, newId } }, { mergeKey });
  session.closeGesture();
  session.select({ kind: 'clips', ids: [newId] });
}

const VOICE: SilenceOptions = { threshold: 0.06, minimum: 0.4, padding: 0.05 };

/** Baja un clip de audio mientras suenan los demás. Devuelve `false` si no coincide con ninguno. */
export async function duckUnderOthers(session: EditorSession, clipId: string): Promise<boolean> {
  const music = currentClip(session, clipId);
  if (!music) return false;
  const others = documentOf(session)
    .tracks.filter((track) => !track.muted)
    .flatMap((track) => track.clips)
    .filter(
      (clip): clip is MediaClip =>
        clip.kind === 'media' &&
        clip.id !== clipId &&
        clip.audio.volume > 0 &&
        clip.start < clipEnd(music) &&
        clipEnd(clip) > music.start,
    );
  const voice = await Promise.all(
    others.map(async (clip) => {
      const levels = await levelsOf(session, clip.assetId);
      const whole = { start: clip.start, end: clipEnd(clip) };
      return levels ? invertRanges(whole, findSilences(clip, levels, VOICE)) : [];
    }),
  );
  const { volume } = music.audio;
  const curve = duckingCurve({ start: music.start, end: clipEnd(music) }, voice.flat(), {
    low: Math.round(volume * 25) / 100,
    high: volume,
    ramp: 0.3,
  });
  if (!curve || !currentClip(session, clipId)) return false;
  session.execute({ type: 'clips.setVolumeCurve', payload: { clipId, curve } });
  return true;
}
