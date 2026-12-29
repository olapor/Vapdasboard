import { z } from 'zod';
import { clipLutSchema } from '../project/lut';
import {
  clipEnd,
  clipSchema,
  keyframesSchema,
  mediaClipSchema,
  textClipSchema,
  textHighlightSchema,
  textStyleSchema,
} from '../project/clip';
import type { Clip } from '../project/clip';
import { deepCopy } from '../project/deep-copy';
import { replaceSource, splitClip, trimClip } from '../timeline/edit';
import { snapToFrame } from '../timeline/timing';
import {
  canPlace,
  clearRange,
  findClip,
  moveOutgoingTransition,
  sortClips,
} from '../timeline/track';
import { assignCopy, sameData } from './assign-copy';
import { setHighlight } from './caption-commands';
import { define } from './define';
import { editableClip } from './editable-clip';

const { transform, color, curves, blend, effects, framing, chroma } = mediaClipSchema.shape;

/** Aspecto de un clip que se puede llevar a otros. */
export const clipLookSchema = z.strictObject({
  transform,
  color,
  curves,
  blend,
  effects,
  /** Solo de vídeos e imágenes. */
  framing: framing.exactOptional(),
  chroma: chroma.exactOptional(),
  /** Todo el estilo menos lo escrito. Solo se aplica a textos. */
  text: textStyleSchema.omit({ content: true }).exactOptional(),
  animation: textClipSchema.shape.animation.exactOptional(),
  highlight: textHighlightSchema.nullable().exactOptional(),
  lut: clipLutSchema.nullable().exactOptional(),
});
export type ClipLook = z.infer<typeof clipLookSchema>;

/** Montaje: lo que cambia un clip y, a la vez, dónde quedan los que le siguen. */
export const arrangeCommands = {
  /** Recorta un extremo y arrastra lo que venga después en la misma pista: no deja hueco. */
  'clips.trimRipple': define({
    payload: z.strictObject({
      clipId: z.string(),
      edge: z.enum(['start', 'end']),
      time: z.int(),
    }),
    apply: (draft, { clipId, edge, time }) => {
      const found = editableClip(draft, clipId);
      if (!found) return;
      const { track, clip, index, asset } = found;
      const { start, duration } = clip;
      const limits = { min: start, max: clipEnd(clip) };
      const trimmed = trimClip(clip, asset, {
        edge,
        time,
        limits,
        rate: draft.settings.frameRate,
      });
      Object.assign(clip, trimmed, { start });
      const shift = duration - clip.duration;
      if (shift === 0) return;
      for (const later of track.clips.slice(index + 1)) later.start -= shift;
    },
  }),
  /** Coloca un clip en un corte y retrasa lo que venga después en su pista. */
  'clips.insertRipple': define({
    payload: z.strictObject({ trackId: z.string(), clip: clipSchema }),
    apply: (draft, { trackId, clip }) => {
      const track = draft.tracks.find(({ id }) => id === trackId);
      if (!track || track.locked || !canPlace(draft, clip, track)) return;
      const crossed = track.clips.some(
        (other) => other.start < clip.start && clipEnd(other) > clip.start,
      );
      if (crossed || findClip(draft, clip.id)) return;
      for (const later of track.clips) if (later.start >= clip.start) later.start += clip.duration;
      track.clips.push(clip);
      sortClips(track);
    },
  }),
  /** Quita varios tramos de un clip, en tiempos de la timeline, y junta lo que queda. */
  'clips.removeRanges': define({
    payload: z.strictObject({
      clipId: z.string(),
      ranges: z.array(z.strictObject({ start: z.int(), end: z.int() })),
      /** Para los trozos nuevos: uno por tramo quitado basta. */
      newIds: z.array(z.string().min(1)),
    }),
    apply: (draft, { clipId, ranges, newIds }) => {
      const found = editableClip(draft, clipId);
      if (!found) return;
      const { track, clip, index } = found;
      const rate = draft.settings.frameRate;
      const pieces: Clip[] = [];
      let rest: Clip | undefined = clip;
      for (const range of [...ranges].sort((a, b) => a.start - b.start)) {
        if (!rest) break;
        const from = snapToFrame(Math.max(range.start, rest.start), rate);
        const to = snapToFrame(Math.min(range.end, clipEnd(rest)), rate);
        if (to <= from) continue;
        if (from > rest.start) {
          const [kept, after]: [Clip, Clip] = splitClip(rest, from);
          pieces.push(kept);
          rest = after;
        }
        rest = to < clipEnd(rest) ? splitClip(rest, to)[1] : undefined;
      }
      if (rest) pieces.push(rest);
      const total = pieces.reduce((sum, piece) => sum + piece.duration, 0);
      // Un clip en el que no queda nada no se borra: seguramente el umbral estaba mal elegido.
      if (total === 0 || total === clip.duration || pieces.length > newIds.length + 1) return;
      const removed = clip.duration - total;
      let position = clip.start;
      const placed = pieces.map((piece, order) => {
        const moved = { ...piece, id: newIds[order - 1] ?? clip.id, start: position };
        position += piece.duration;
        return moved;
      });
      moveOutgoingTransition(track, clip.id, placed.at(-1)?.id ?? clip.id);
      for (const later of track.clips.slice(index + 1)) later.start -= removed;
      track.clips.splice(index, 1, ...placed);
    },
  }),
  /** Pasa el sonido de un vídeo a una pista de audio, en el mismo sitio, y silencia el original. */
  'clips.detachAudio': define({
    payload: z.strictObject({
      clipId: z.string(),
      trackId: z.string(),
      newId: z.string().min(1),
    }),
    apply: (draft, { clipId, trackId, newId }) => {
      const found = editableClip(draft, clipId);
      const target = draft.tracks.find((track) => track.id === trackId);
      if (found?.clip.kind !== 'media' || found.track.kind !== 'video' || !target) return;
      const { clip } = found;
      if (target.kind !== 'audio' || !canPlace(draft, clip, target)) return;
      const { volume } = clip.keyframes;
      if (clip.audio.volume === 0 && !volume) return; // No queda sonido que separar.
      clearRange(target, clip.start, clipEnd(clip), (id) => `${id}~${newId}`);
      target.clips.push({
        ...deepCopy(clip),
        id: newId,
        keyframes: volume ? { volume: volume.map((item) => ({ ...item })) } : {},
      });
      sortClips(target);
      clip.audio = { volume: 0, fadeIn: 0, fadeOut: 0 };
      if (volume) Reflect.deleteProperty(clip.keyframes, 'volume');
    },
  }),
  /** Pone otro archivo en el sitio de un clip. Se conservan recorte, aspecto, animación y sonido. */
  'clips.replaceMedia': define({
    payload: z.strictObject({ clipId: z.string(), assetId: z.string() }),
    apply: (draft, { clipId, assetId }) => {
      const found = editableClip(draft, clipId);
      const asset = draft.assets[assetId];
      if (found?.clip.kind !== 'media' || !asset || found.clip.assetId === assetId) return;
      const { clip, track } = found;
      if (!canPlace(draft, { ...clip, assetId }, track)) return;
      const replaced = replaceSource(clip, found.asset, asset, draft.settings.frameRate);
      if (!replaced.ramp) delete clip.ramp;
      Object.assign(clip, replaced);
    },
  }),
  /** Junta todos los clips de una pista. */
  'clips.closeGaps': define({
    payload: z.strictObject({ trackId: z.string() }),
    apply: (draft, { trackId }) => {
      const track = draft.tracks.find((candidate) => candidate.id === trackId);
      if (!track || track.locked) return;
      let position = 0;
      for (const clip of track.clips) {
        if (clip.start !== position) clip.start = position;
        position += clip.duration;
      }
    },
  }),
  'clips.applyLook': define({
    payload: z.strictObject({ clipIds: z.array(z.string()), look: clipLookSchema }),
    apply: (draft, { clipIds, look }) => {
      for (const clipId of clipIds) {
        const found = editableClip(draft, clipId);
        if (!found || found.track.kind === 'audio') continue;
        const { clip } = found;
        const { transform, color, curves, blend, effects } = look;
        assignCopy(clip, { transform, color, curves, blend, effects });
        if (look.lut) clip.lut = { ...look.lut };
        else if (look.lut === null) Reflect.deleteProperty(clip, 'lut');
        if (clip.kind === 'text') {
          if (look.text) assignCopy(clip.text, look.text);
          if (look.animation) assignCopy(clip, { animation: look.animation });
          if (look.highlight !== undefined) setHighlight(clip, look.highlight);
        } else if (look.framing) {
          assignCopy(clip, { framing: look.framing, chroma: look.chroma ?? null });
        }
        // Con keyframes, el valor copiado no se vería.
        for (const name of ['x', 'y', 'scale', 'rotation', 'opacity'] as const) {
          if (clip.keyframes[name]) Reflect.deleteProperty(clip.keyframes, name);
        }
      }
    },
  }),
  'clips.setKeepPitch': define({
    payload: z.strictObject({ clipId: z.string(), keepPitch: z.boolean() }),
    apply(document, { clipId, keepPitch }) {
      const clip = editableClip(document, clipId)?.clip;
      if (clip?.kind !== 'media') return;
      if (keepPitch) delete clip.audio.keepPitch;
      else clip.audio.keepPitch = false;
    },
  }),
  /** Sustituye el volumen de un clip por una curva, con tiempos relativos a su inicio. */
  'clips.setVolumeCurve': define({
    payload: z.strictObject({
      clipId: z.string(),
      curve: keyframesSchema.shape.volume.unwrap(),
    }),
    apply: (draft, { clipId, curve }) => {
      const clip = editableClip(draft, clipId)?.clip;
      if (clip?.kind !== 'media' || sameData(clip.keyframes.volume, curve)) return;
      clip.keyframes.volume = curve;
    },
  }),
  /** Sube o baja una pista. En el documento van de abajo arriba. */
  'tracks.move': define({
    payload: z.strictObject({
      trackId: z.string(),
      offset: z.union([z.literal(1), z.literal(-1)]),
    }),
    apply: (draft, { trackId, offset }) => {
      const index = draft.tracks.findIndex((track) => track.id === trackId);
      const [track, other] = [draft.tracks[index], draft.tracks[index + offset]];
      if (!track || !other) return;
      draft.tracks[index] = other;
      draft.tracks[index + offset] = track;
    },
  }),
};
