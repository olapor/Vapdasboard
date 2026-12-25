import { clipEnd } from '../project/clip';
import type { Clip } from '../project/clip';
import type { AssetKind } from '../project/asset';
import type { ProjectDocument, Track, TrackKind } from '../project/schema';
import { frameDuration } from '../time';
import type { FrameRate } from '../time';
import { splitTiming } from './timing';

export function trackAccepts(track: TrackKind, asset: AssetKind): boolean {
  return track === 'video' ? asset !== 'audio' : track === 'audio' && asset === 'audio';
}

export function findClip(
  document: ProjectDocument,
  clipId: string,
): { track: Track; clip: Clip; index: number } | undefined {
  for (const track of document.tracks) {
    const index = track.clips.findIndex((clip) => clip.id === clipId);
    const clip = track.clips[index];
    if (clip) return { track, clip, index };
  }
  return undefined;
}

/** Final del último clip del proyecto. */
export function projectDuration(document: Pick<ProjectDocument, 'tracks'>): number {
  return Math.max(
    0,
    ...document.tracks.map((track) => {
      const last = track.clips.at(-1);
      return last ? clipEnd(last) : 0;
    }),
  );
}

export function sortClips(track: Track): void {
  track.clips.sort((a, b) => a.start - b.start);
}

/**
 * Deja libre un tramo de la pista: quita lo que queda dentro y recorta lo que sobresale. Si un clip
 * lo abarca entero, se parte en dos y la segunda mitad toma su identidad de `createId`.
 */
export function clearRange(
  track: Track,
  from: number,
  to: number,
  createId: (clipId: string) => string,
): void {
  track.clips = track.clips.flatMap((clip) => {
    const end = clipEnd(clip);
    if (end <= from || clip.start >= to) return [clip];
    const pieces: Clip[] = [];
    if (clip.start < from) pieces.push({ ...clip, ...splitTiming(clip, from)[0] });
    if (end > to) {
      const id = pieces.length > 0 ? createId(clip.id) : clip.id;
      pieces.push({ ...clip, ...splitTiming(clip, to)[1], id });
    }
    return pieces;
  });
}

/** Desplaza lo justo los clips que se solapan con el anterior. Requiere la pista ordenada. */
export function pushOverlaps(track: Track): void {
  let end = 0;
  for (const clip of track.clips) {
    if (clip.start < end) clip.start = end;
    end = clipEnd(clip);
  }
}

/** Ajusta los clips a la rejilla de fotogramas tras cambiar la frecuencia del proyecto. */
export function conformTrack(track: Track, rate: FrameRate): void {
  const frame = frameDuration(rate);
  for (const clip of track.clips) {
    const start = Math.round(clip.start / frame) * frame;
    const end = Math.round(clipEnd(clip) / frame) * frame;
    clip.start = start;
    clip.duration = Math.max(frame, end - start);
  }
  pushOverlaps(track);
}

const TRACK_PREFIX: Record<TrackKind, string> = { video: 'V', audio: 'A', text: 'T' };

export function nextTrackName(tracks: readonly Track[], kind: TrackKind): string {
  const prefix = TRACK_PREFIX[kind];
  const numbers = tracks
    .filter((track) => track.kind === kind)
    .map((track) => Number(track.name.slice(prefix.length)) || 0);
  return `${prefix}${Math.max(0, ...numbers) + 1}`;
}
