import type { Draft } from 'immer';
import { z } from 'zod';
import { assetSchema } from '../project/asset';
import { clipSchema, clipEnd, speedSchema } from '../project/clip';
import { projectNameSchema, projectSettingsSchema, trackKindSchema } from '../project/schema';
import { changeSpeed, snapToFrame, splitTiming, trimEnd, trimStart } from '../timeline/timing';
import {
  clearRange,
  conformTrack,
  findClip,
  nextTrackName,
  pushOverlaps,
  sortClips,
  trackAccepts,
} from '../timeline/track';
import type { Clip } from '../project/clip';
import type { ProjectDocument } from '../project/schema';

interface CommandDefinition<Schema extends z.ZodType> {
  payload: Schema;
  apply: (draft: Draft<ProjectDocument>, payload: z.output<Schema>) => void;
}

function define<Schema extends z.ZodType>(definition: CommandDefinition<Schema>) {
  return definition;
}

export const commandRegistry = {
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
        for (const track of draft.tracks) conformTrack(track, frameRate);
      }
    },
  }),
  'assets.add': define({
    payload: z.strictObject({ assets: z.array(assetSchema) }),
    apply: (draft, { assets }) => {
      for (const asset of assets) draft.assets[asset.id] ??= asset;
    },
  }),
  'assets.remove': define({
    payload: z.strictObject({ ids: z.array(z.string()) }),
    apply: (draft, { ids }) => {
      for (const id of ids) Reflect.deleteProperty(draft.assets, id);
      for (const track of draft.tracks) {
        const kept = track.clips.filter((clip) => !ids.includes(clip.assetId));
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
        return [{ trackId, clip: { ...found.clip, start: position } }];
      });
      if (!items.every((item) => fits(draft, item))) return;
      // Primero se retiran todos: un grupo no debe recortarse a sí mismo al desplazarse.
      const moving = new Set(items.map((item) => item.clip.id));
      for (const track of draft.tracks) {
        if (track.clips.some((clip) => moving.has(clip.id))) {
          track.clips = track.clips.filter((clip) => !moving.has(clip.id));
        }
      }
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
      const rate = draft.settings.frameRate;
      const previous = track.clips[index - 1];
      const next = track.clips[index + 1];
      const timing =
        edge === 'start'
          ? trimStart(clip, asset, time, previous ? clipEnd(previous) : 0, rate)
          : trimEnd(clip, asset, time, next?.start ?? Infinity, rate);
      Object.assign(clip, timing);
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
        const [left, right] = splitTiming(clip, cut);
        track.clips.splice(index + 1, 0, { ...clip, ...right, id: newId });
        Object.assign(clip, left);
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
      if (!found || found.asset.kind === 'image' || found.clip.speed === speed) return;
      Object.assign(found.clip, changeSpeed(found.clip, speed, draft.settings.frameRate));
      pushOverlaps(found.track);
    },
  }),
  'tracks.add': define({
    payload: z.strictObject({ id: z.string().min(1), kind: trackKindSchema }),
    apply: (draft, { id, kind }) => {
      const name = nextTrackName(draft.tracks, kind);
      const track = { id, kind, name, muted: false, hidden: false, locked: false, clips: [] };
      // El audio crece hacia abajo y lo visual hacia arriba, que es delante en la imagen.
      if (kind === 'audio') draft.tracks.unshift(track);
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
}

function fits(draft: ProjectDocument, { trackId, clip }: Placement): boolean {
  const track = draft.tracks.find((candidate) => candidate.id === trackId);
  const asset = draft.assets[clip.assetId];
  return !!track && !!asset && !track.locked && trackAccepts(track.kind, asset.kind);
}

/** Todo o nada: si un clip no cabe en su destino, no se coloca ninguno. */
function place(draft: Draft<ProjectDocument>, items: readonly Placement[]): void {
  if (!items.every((item) => fits(draft, item))) return;
  for (const { trackId, clip } of items) {
    const track = draft.tracks.find((candidate) => candidate.id === trackId);
    if (!track) continue;
    // Determinista: rehacer debe producir exactamente el mismo documento.
    clearRange(track, clip.start, clipEnd(clip), (id) => `${id}~${clip.id}`);
    track.clips.push(clip);
    sortClips(track);
  }
}

function editableClip(draft: Draft<ProjectDocument>, clipId: string) {
  const found = findClip(draft, clipId);
  const asset = found && draft.assets[found.clip.assetId];
  return found && asset && !found.track.locked ? { ...found, asset } : undefined;
}

type Registry = typeof commandRegistry;
export type CommandType = keyof Registry;

/** Objeto serializable que describe un cambio en el proyecto. */
export type Command = {
  [T in CommandType]: { type: T; payload: z.input<Registry[T]['payload']> };
}[CommandType];
