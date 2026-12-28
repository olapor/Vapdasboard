import { clipEnd } from '../project/clip';
import type { Clip } from '../project/clip';
import type { AssetKind } from '../project/asset';
import type { ProjectDocument, Track, TrackKind } from '../project/schema';
import { contiguousPairs, fitTransition } from '../project/transition';
import { frameDuration } from '../time';
import type { FrameRate } from '../time';
import { fitFades, splitClip } from './edit';
import { coverDuration } from './timing';

export type ClipContent = AssetKind | 'text';

/** Qué contiene un clip. `undefined` si su recurso no existe. */
export const clipContent = (
  document: Pick<ProjectDocument, 'assets'>,
  clip: Clip,
): ClipContent | undefined => (clip.kind === 'text' ? 'text' : document.assets[clip.assetId]?.kind);

export function trackAccepts(track: TrackKind, content: ClipContent): boolean {
  return track === 'video' ? content === 'video' || content === 'image' : track === content;
}

/**
 * Si un clip cabe en una pista. `from` es la que ocupa, si ya está en la timeline: un vídeo en una pista
 * de audio es solo su sonido, y no puede cruzar a las de vídeo ni al revés sin querer.
 */
export function canPlace(
  document: Pick<ProjectDocument, 'assets'>,
  clip: Clip,
  target: Track,
  from?: Track,
): boolean {
  if (target.locked) return false;
  const asset = clip.kind === 'media' ? document.assets[clip.assetId] : undefined;
  if (asset?.kind === 'video' && (from ?? target).kind === 'audio') {
    return target.kind === 'audio' && asset.audio !== null;
  }
  const content = clipContent(document, clip);
  return content !== undefined && trackAccepts(target.kind, content);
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
  const renamed = new Map<string, string>();
  track.clips = track.clips.flatMap((clip) => {
    const end = clipEnd(clip);
    if (end <= from || clip.start >= to) return [clip];
    const pieces: Clip[] = [];
    if (clip.start < from) pieces.push(splitClip(clip, from)[0]);
    if (end > to) {
      const id = pieces.length > 0 ? createId(clip.id) : clip.id;
      if (id !== clip.id) renamed.set(clip.id, id);
      pieces.push({ ...splitClip(clip, to)[1], id });
    }
    return pieces;
  });
  for (const [id, newId] of renamed) moveOutgoingTransition(track, id, newId);
}

/** Al partir un clip, la transición de su final pasa a la segunda mitad. */
export function moveOutgoingTransition(track: Track, clipId: string, newId: string): void {
  const transition = track.transitions.find(({ from }) => from === clipId);
  if (transition) transition.from = newId;
}

/**
 * Ajusta las transiciones a los clips que han quedado: retira las que ya no unen dos clips contiguos
 * y acorta las que no caben. Se ejecuta tras cada comando, así que ninguno puede olvidarlo.
 */
export function settleTransitions(track: Track, rate: FrameRate): void {
  if (track.transitions.length === 0) return;
  const pairs = new Map(contiguousPairs(track).map((pair) => [pair.from.id, pair]));
  const durations = track.transitions.map(({ from, to, duration }) => {
    const pair = pairs.get(from);
    return pair?.to.id === to ? fitTransition(pair, duration, rate) : undefined;
  });
  track.transitions.forEach((transition, index) => {
    const duration = durations[index];
    if (duration !== undefined) transition.duration = duration;
  });
  if (durations.includes(undefined)) {
    track.transitions = track.transitions.filter((_, index) => durations[index] !== undefined);
  }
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
export function conformTrack(
  track: Track,
  rate: FrameRate,
  assets: ProjectDocument['assets'],
): void {
  const frame = frameDuration(rate);
  for (const clip of track.clips) {
    const start = Math.round(clip.start / frame) * frame;
    const end = Math.round(clipEnd(clip) / frame) * frame;
    clip.start = start;
    clip.duration = Math.max(frame, end - start);
    if (clip.kind === 'media') {
      clip.audio = fitFades(clip.audio, clip.duration);
      clip.sourceOut = coverDuration(clip, assets[clip.assetId]);
    }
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
