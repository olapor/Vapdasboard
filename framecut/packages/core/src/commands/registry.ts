import type { Draft } from 'immer';
import { z } from 'zod';
import { assetNameSchema, assetSchema } from '../project/asset';
import { clipSchema, clipEnd, speedRampSchema, speedSchema } from '../project/clip';
import {
  projectNameSchema,
  projectSettingsSchema,
  trackKindSchema,
  trackSchema,
} from '../project/schema';
import { changeClipSpeed, splitClip, trimClip } from '../timeline/edit';
import { snapToFrame } from '../timeline/timing';
import {
  canPlace,
  clearRange,
  conformTrack,
  findClip,
  moveOutgoingTransition,
  nextTrackName,
  pushOverlaps,
  sortClips,
} from '../timeline/track';
import type { Clip } from '../project/clip';
import type { ProjectDocument, Track } from '../project/schema';
import { arrangeCommands } from './arrange-commands';
import { captionCommands } from './caption-commands';
import { clipCommands } from './clip-commands';
import { sameData } from './assign-copy';
import { define } from './define';
import { editableClip } from './editable-clip';
import { transitionCommands } from './transition-commands';

export const commandRegistry = {
  ...clipCommands,
  ...arrangeCommands,
  ...transitionCommands,
  ...captionCommands,
  'project.rename': define({
    payload: z.strictObject({ name: projectNameSchema }),
    apply: (draft, { name }) => {
      draft.name = name;
    },
  }),
  'project.updateSettings': define({
    payload: projectSettingsSchema.partial(),
    apply: (draft, changes) => {
      const { frameRate, ...rest } = changes;
      for (const [key, value] of Object.entries(rest)) {
        if (value !== undefined) Object.assign(draft.settings, { [key]: value });
      }
      // Campo a campo: reasignar el objeto generaría un cambio aunque el valor fuese el mismo.
      if (frameRate) {
        Object.assign(draft.settings.frameRate, frameRate);
        for (const track of draft.tracks) conformTrack(track, frameRate, draft.assets);
        const markers = [...new Set(draft.markers.map((time) => snapToFrame(time, frameRate)))];
        if (markers.some((time, index) => time !== draft.markers[index])) draft.markers = markers;
      }
    },
  }),
  /** Señala o deja de señalar un momento. */
  'markers.set': define({
    payload: z.strictObject({ time: z.int().nonnegative(), marked: z.boolean() }),
    apply: (draft, { time, marked }) => {
      const at = snapToFrame(time, draft.settings.frameRate);
      if (draft.markers.includes(at) === marked) return;
      draft.markers = marked
        ? [...draft.markers, at].sort((a, b) => a - b)
        : draft.markers.filter((other) => other !== at);
    },
  }),
  'assets.add': define({
    payload: z.strictObject({ assets: z.array(assetSchema) }),
    apply: (draft, { assets }) => {
      for (const asset of assets) draft.assets[asset.id] ??= asset;
    },
  }),
  /** Solo cambia cómo se llama en el proyecto: el archivo original no se toca. */
  'assets.rename': define({
    payload: z.strictObject({ id: z.string(), name: assetNameSchema }),
    apply: (draft, { id, name }) => {
      const asset = draft.assets[id];
      if (asset) asset.name = name;
    },
  }),
  'assets.remove': define({
    payload: z.strictObject({ ids: z.array(z.string()) }),
    apply: (draft, { ids }) => {
      for (const id of ids) Reflect.deleteProperty(draft.assets, id);
      for (const track of draft.tracks) {
        const kept = track.clips.filter(
          (clip) => clip.kind === 'text' || !ids.includes(clip.assetId),
        );
        if (kept.length < track.clips.length) track.clips = kept;
      }
    },
  }),
  /** Coloca clips nuevos. Como al mover, sustituyen lo que hubiera debajo. */
  'clips.add': define({
    payload: z.strictObject({
      items: z.array(z.strictObject({ trackId: z.string(), clip: clipSchema })),
    }),
    apply: (draft, { items }) => {
      place(draft, items);
    },
  }),
  'clips.move': define({
    payload: z.strictObject({
      moves: z.array(
        z.strictObject({ clipId: z.string(), trackId: z.string(), start: z.int().nonnegative() }),
      ),
    }),
    apply: (draft, { moves }) => {
      const items = moves.flatMap(({ clipId, trackId, start }) => {
        const found = findClip(draft, clipId);
        if (!found || found.track.locked) return [];
        const position = snapToFrame(start, draft.settings.frameRate);
        if (found.track.id === trackId && found.clip.start === position) return [];
        return [{ trackId, clip: { ...found.clip, start: position }, from: found.track }];
      });
      if (!items.every((item) => fits(draft, item))) return;
      // Primero se retiran todos: un grupo no debe recortarse a sí mismo al desplazarse.
      const moving = new Set(items.map((item) => item.clip.id));
      for (const track of draft.tracks) {
        if (track.clips.some((clip) => moving.has(clip.id))) {
          track.clips = track.clips.filter((clip) => !moving.has(clip.id));
        }
      }
      carryTransitions(draft, items);
      place(draft, items);
    },
  }),
  'clips.trim': define({
    payload: z.strictObject({
      clipId: z.string(),
      edge: z.enum(['start', 'end']),
      time: z.int(),
    }),
    apply: (draft, { clipId, edge, time }) => {
      const found = editableClip(draft, clipId);
      if (!found) return;
      const { track, clip, index, asset } = found;
      const previous = track.clips[index - 1];
      const next = track.clips[index + 1];
      const limits = { min: previous ? clipEnd(previous) : 0, max: next?.start ?? Infinity };
      const rate = draft.settings.frameRate;
      Object.assign(clip, trimClip(clip, asset, { edge, time, limits, rate }));
    },
  }),
  'clips.split': define({
    payload: z.strictObject({
      time: z.int(),
      splits: z.array(z.strictObject({ clipId: z.string(), newId: z.string().min(1) })),
    }),
    apply: (draft, { time, splits }) => {
      const cut = snapToFrame(time, draft.settings.frameRate);
      for (const { clipId, newId } of splits) {
        const found = editableClip(draft, clipId);
        if (!found) continue;
        const { track, clip, index } = found;
        if (cut <= clip.start || cut >= clipEnd(clip)) continue;
        const [left, right] = splitClip(clip, cut);
        track.clips.splice(index, 1, left, { ...right, id: newId });
        moveOutgoingTransition(track, clipId, newId);
      }
    },
  }),
  'clips.remove': define({
    payload: z.strictObject({
      clipIds: z.array(z.string()),
      /** Cierra el hueco adelantando lo que viene después en la misma pista. */
      ripple: z.boolean(),
    }),
    apply: (draft, { clipIds, ripple }) => {
      for (const track of draft.tracks) {
        if (track.locked || !track.clips.some((clip) => clipIds.includes(clip.id))) continue;
        let removed = 0;
        track.clips = track.clips.flatMap((clip) => {
          if (clipIds.includes(clip.id)) {
            removed += clip.duration;
            return [];
          }
          return ripple && removed > 0 ? [{ ...clip, start: clip.start - removed }] : [clip];
        });
      }
    },
  }),
  /** Mantiene el tramo de origen. Si el clip crece, empuja a los siguientes lo justo. */
  'clips.setSpeed': define({
    payload: z.strictObject({ clipId: z.string(), speed: speedSchema }),
    apply: (draft, { clipId, speed }) => {
      const found = editableClip(draft, clipId);
      if (!found?.asset || found.asset.kind === 'image') return;
      const { clip, track } = found;
      if (clip.kind !== 'media' || (clip.speed === speed && !clip.ramp)) return;
      const changed = changeClipSpeed(clip, { speed }, draft.settings.frameRate);
      delete clip.ramp;
      Object.assign(clip, changed);
      pushOverlaps(track);
    },
  }),
  /** Velocidad que cambia a lo largo del clip. También mantiene el tramo de origen. */
  'clips.setSpeedRamp': define({
    payload: z.strictObject({ clipId: z.string(), ramp: speedRampSchema }),
    apply: (draft, { clipId, ramp }) => {
      const found = editableClip(draft, clipId);
      if (!found?.asset || found.asset.kind === 'image') return;
      const { clip, track } = found;
      if (clip.kind !== 'media' || sameData(clip.ramp, ramp)) return;
      Object.assign(clip, changeClipSpeed(clip, { speed: 1, ramp }, draft.settings.frameRate));
      pushOverlaps(track);
    },
  }),
  'tracks.add': define({
    payload: z.strictObject({ id: z.string().min(1), kind: trackKindSchema }),
    apply: (draft, { id, kind }) => {
      const name = nextTrackName(draft.tracks, kind);
      const flags = { muted: false, hidden: false, locked: false };
      const track = { id, kind, name, ...flags, clips: [], transitions: [] };
      // El audio crece hacia abajo y lo visual hacia arriba, que es delante en la imagen. Un vídeo
      // nuevo queda detrás de los textos: si no, los taparía.
      const firstText = draft.tracks.findIndex((other) => other.kind === 'text');
      if (kind === 'audio') draft.tracks.unshift(track);
      else if (kind === 'video' && firstText !== -1) draft.tracks.splice(firstText, 0, track);
      else draft.tracks.push(track);
    },
  }),
  'tracks.remove': define({
    payload: z.strictObject({ trackId: z.string() }),
    apply: (draft, { trackId }) => {
      const index = draft.tracks.findIndex((track) => track.id === trackId);
      if (index !== -1) draft.tracks.splice(index, 1);
    },
  }),
  'tracks.update': define({
    payload: z.strictObject({
      trackId: z.string(),
      changes: z.strictObject({
        muted: z.boolean().exactOptional(),
        hidden: z.boolean().exactOptional(),
        locked: z.boolean().exactOptional(),
        name: trackSchema.shape.name.exactOptional(),
      }),
    }),
    apply: (draft, { trackId, changes }) => {
      const track = draft.tracks.find((candidate) => candidate.id === trackId);
      if (track) Object.assign(track, changes);
    },
  }),
};

interface Placement {
  trackId: string;
  clip: Clip;
  /** Pista de la que viene. */
  from?: Track;
}

function fits(draft: ProjectDocument, { trackId, clip, from }: Placement): boolean {
  const track = draft.tracks.find((candidate) => candidate.id === trackId);
  return !!track && canPlace(draft, clip, track, from);
}

/** Todo o nada: si un clip no cabe en su destino, no se coloca ninguno. */
function place(draft: Draft<ProjectDocument>, items: readonly Placement[]): void {
  if (!items.every((item) => fits(draft, item))) return;
  for (const { trackId, clip } of items) {
    const track = draft.tracks.find((candidate) => candidate.id === trackId);
    if (!track) continue;
    // Determinista: rehacer debe producir exactamente el mismo documento.
    const pieceId = (id: string) => unusedId(draft, items, `${id}~${clip.id}`);
    clearRange(track, clip.start, clipEnd(clip), pieceId);
    track.clips.push(clip);
    sortClips(track);
  }
}

/** Dos clips que cambian juntos de pista se llevan la transición que los une. */
function carryTransitions(draft: Draft<ProjectDocument>, items: readonly Placement[]): void {
  const destination = new Map(items.map(({ clip, trackId }) => [clip.id, trackId]));
  for (const track of draft.tracks) {
    for (const transition of [...track.transitions]) {
      const target = destination.get(transition.from);
      if (!target || target === track.id || destination.get(transition.to) !== target) continue;
      track.transitions = track.transitions.filter((other) => other !== transition);
      draft.tracks.find(({ id }) => id === target)?.transitions.push({ ...transition });
    }
  }
}

/** Repetir la misma sustitución daría dos veces el mismo identificador. */
function unusedId(draft: ProjectDocument, pending: readonly Placement[], wanted: string): string {
  let id = wanted;
  const taken = () => findClip(draft, id) || pending.some(({ clip }) => clip.id === id);
  while (taken()) id += '~';
  return id;
}

type Registry = typeof commandRegistry;
export type CommandType = keyof Registry;

/** Objeto serializable que describe un cambio en el proyecto. */
export type Command = {
  [T in CommandType]: { type: T; payload: z.input<Registry[T]['payload']> };
}[CommandType];
