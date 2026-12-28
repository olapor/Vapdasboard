import { createEditState, execute } from './commands/history';
import type { Command, EditState } from './commands/history';
import { createMediaClip, createTextClip } from './project/clip';
import type { Clip, MediaClip } from './project/clip';
import type { Asset } from './project/asset';
import { createProject } from './project/create';
import { FLICKS_PER_SECOND } from './time';

/** Proyecto de ejemplo para las pruebas: a 25 fps, con las pistas A1, V1 y T1. */
export const S = FLICKS_PER_SECOND;
export const FRAME = S / 25;

const video: Asset = {
  kind: 'video',
  id: 'video',
  name: 'v.mp4',
  bytes: 1,
  duration: 10 * S,
  width: 1920,
  height: 1080,
  averageFrameRate: 25,
  videoCodec: 'H.264',
  audio: { codec: 'AAC', channels: 2, sampleRate: 48000 },
};
const audio: Asset = {
  kind: 'audio',
  id: 'audio',
  name: 'a.mp3',
  bytes: 1,
  duration: 10 * S,
  audio: { codec: 'MP3', channels: 2, sampleRate: 48000 },
};
const image: Asset = { kind: 'image', id: 'image', name: 'i.png', bytes: 1, width: 1, height: 1 };

/** Tiempos en segundos. Por defecto usa el principio del vídeo. */
export function media(
  id: string,
  start: number,
  duration: number,
  extra: Partial<MediaClip> = {},
): MediaClip {
  const sourceIn = extra.sourceIn ?? 0;
  return {
    ...createMediaClip({
      id,
      assetId: 'video',
      start: start * S,
      duration: duration * S,
      sourceIn,
      sourceOut: sourceIn + duration * S * (extra.speed ?? 1),
      speed: 1,
    }),
    ...extra,
  };
}

export const text = (id: string, start: number, duration: number) =>
  createTextClip({
    id,
    start: start * S,
    duration: duration * S,
    preset: 'title',
    content: id,
  });

export function projectWith(clips: { V1?: Clip[]; A1?: Clip[]; T1?: Clip[] }): EditState {
  const project = createProject({ name: 'x' }, { createId: () => 'id', now: new Date(0) });
  const flags = { muted: false, hidden: false, locked: false, transitions: [] };
  return createEditState({
    ...project,
    assets: { video, audio, image },
    tracks: [
      { id: 'A1', kind: 'audio', name: 'A1', ...flags, clips: clips.A1 ?? [] },
      { id: 'V1', kind: 'video', name: 'V1', ...flags, clips: clips.V1 ?? [] },
      { id: 'T1', kind: 'text', name: 'T1', ...flags, clips: clips.T1 ?? [] },
    ],
  });
}

export const run = (state: EditState, ...commands: Command[]) =>
  commands.reduce((current, command) => execute(current, command), state);

export function clipOf(state: EditState, id: string): Clip {
  const clip = state.document.tracks.flatMap((track) => track.clips).find((c) => c.id === id);
  if (!clip) throw new Error(`No existe el clip ${id}`);
  return clip;
}

export const trackOf = (state: EditState, id: string) => {
  const track = state.document.tracks.find((candidate) => candidate.id === id);
  if (!track) throw new Error(`No existe la pista ${id}`);
  return track;
};
