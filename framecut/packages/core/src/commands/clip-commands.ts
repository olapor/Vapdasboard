import { current } from 'immer';
import type { Draft } from 'immer';
import { z } from 'zod';
import { IDENTITY_TRANSFORM, NEUTRAL_COLOR, neutralCurves, neutralFraming } from '../frame/graph';
import type { Crop } from '../frame/graph';
import {
  animatablePropertySchema,
  blendModeSchema,
  chromaSchema,
  clipAudioSchema,
  colorSchema,
  cropSchema,
  curvePointsSchema,
  curveSchema,
  curvesSchema,
  DEFAULT_AUDIO,
  DEFAULT_TEXT,
  effectSchema,
  effectTypeSchema,
  framingSchema,
  MAX_CROP,
  textAnimationSchema,
  textStyleSchema,
  transformSchema,
} from '../project/clip';
import type { AnimatableProperty, Clip, Keyframe } from '../project/clip';
import { clipLutSchema, lutSchema, MAX_LUTS } from '../project/lut';
import { currentFilter, FILTER_NAMES, filterLook } from '../project/filters';
import { hasProperty, keyframeIndexAt, valueAt } from '../project/keyframes';
import type { ProjectDocument } from '../project/schema';
import { frameDuration } from '../time';
import { clipContains } from '../timeline/edit';
import { snapToFrame } from '../timeline/timing';
import { define } from './define';
import { editableClip } from './editable-clip';

const property = z.strictObject({
  clipId: z.string(),
  property: animatablePropertySchema,
  /** Instante de la timeline. */
  time: z.int(),
});

export const clipSectionSchema = z.enum([
  'transform',
  'framing',
  'color',
  'curves',
  'effects',
  'audio',
  'text',
  'animation',
]);
export type ClipSection = z.infer<typeof clipSectionSchema>;

export const clipCommands = {
  /**
   * Cambia propiedades animables. Las que tienen keyframes no tienen un único valor: cambia, o se
   * crea, el del instante indicado. Fuera del clip no hay ninguno que cambiar.
   */
  'clips.setProperties': define({
    payload: z.strictObject({
      clipId: z.string(),
      time: z.int(),
      values: transformSchema
        .extend({ volume: clipAudioSchema.shape.volume })
        .partial()
        .refine((values) => Object.keys(values).length > 0),
    }),
    apply: (draft, { clipId, time, values }) => {
      const clip = editableClip(draft, clipId)?.clip;
      if (!clip) return;
      const at = snapToFrame(time, draft.settings.frameRate);
      for (const name of animatablePropertySchema.options) {
        const value = values[name];
        if (value === undefined || !hasProperty(clip, name)) continue;
        if (!clip.keyframes[name]) setBase(clip, name, value);
        else if (clipContains(clip, at)) setKeyframe(draft, clip, name, at, value);
      }
    },
  }),
  /** Fija en un instante el valor que ya tenía la propiedad. */
  'keyframes.add': define({
    payload: property,
    apply: (draft, { clipId, property: name, time }) => {
      const clip = editableClip(draft, clipId)?.clip;
      const at = snapToFrame(time, draft.settings.frameRate);
      if (!clip || !hasProperty(clip, name) || !clipContains(clip, at)) return;
      if (findKeyframe(draft, clip, name, at)) return;
      setKeyframe(draft, clip, name, at, valueAt(clip, name, at));
    },
  }),
  'keyframes.remove': define({
    payload: property,
    apply: (draft, { clipId, property: name, time }) => {
      const clip = editableClip(draft, clipId)?.clip;
      const keyframe = clip && findKeyframe(draft, clip, name, time);
      if (!keyframe) return;
      const rest = clip.keyframes[name]?.filter((other) => other !== keyframe) ?? [];
      if (rest.length > 0) {
        clip.keyframes[name] = rest;
        return;
      }
      // Sin animación, la propiedad se queda como se veía.
      setBase(clip, name, keyframe.value);
      Reflect.deleteProperty(clip.keyframes, name);
    },
  }),
  'keyframes.setCurve': define({
    payload: property.extend({ curve: curveSchema }),
    apply: (draft, { clipId, property: name, time, curve }) => {
      const clip = editableClip(draft, clipId)?.clip;
      const keyframe = clip && findKeyframe(draft, clip, name, time);
      if (keyframe) keyframe.curve = curve;
    },
  }),
  'clips.setColor': define({
    payload: z.strictObject({ clipId: z.string(), changes: colorSchema.partial() }),
    apply: (draft, { clipId, changes }) => {
      const clip = editableClip(draft, clipId)?.clip;
      if (clip) assignDefined(clip.color, changes);
    },
  }),
  /** Añade el efecto si el clip no lo tenía. */
  'clips.setEffect': define({
    payload: z.strictObject({ clipId: z.string(), effect: effectSchema }),
    apply: (draft, { clipId, effect }) => {
      const clip = editableClip(draft, clipId)?.clip;
      const existing = clip?.effects.find(({ type }) => type === effect.type);
      if (existing) existing.amount = effect.amount;
      else clip?.effects.push(effect);
    },
  }),
  'clips.removeEffect': define({
    payload: z.strictObject({ clipId: z.string(), type: effectTypeSchema }),
    apply: (draft, { clipId, type }) => {
      const clip = editableClip(draft, clipId)?.clip;
      const index = clip?.effects.findIndex((effect) => effect.type === type) ?? -1;
      if (index !== -1) clip?.effects.splice(index, 1);
    },
  }),
  /** Cada lado del recorte se detiene antes de llegar al opuesto. */
  'clips.setFraming': define({
    payload: z.strictObject({
      clipId: z.string(),
      changes: framingSchema.omit({ crop: true }).partial(),
      crop: z.strictObject(cropSchema.shape).partial().optional(),
    }),
    apply: (draft, { clipId, changes, crop = {} }) => {
      const clip = editableClip(draft, clipId)?.clip;
      if (clip?.kind !== 'media') return;
      assignDefined(clip.framing, changes);
      for (const side of ['left', 'top', 'right', 'bottom'] as const) {
        const wanted = crop[side];
        if (wanted === undefined) continue;
        const room = MAX_CROP - clip.framing.crop[OPPOSITE[side]];
        clip.framing.crop[side] = Math.min(wanted, Math.max(0, room));
      }
    },
  }),
  'clips.setBlend': define({
    payload: z.strictObject({ clipId: z.string(), blend: blendModeSchema }),
    apply: (draft, { clipId, blend }) => {
      const clip = editableClip(draft, clipId)?.clip;
      if (clip) clip.blend = blend;
    },
  }),
  /** `null` deja de quitar el color. */
  'clips.setChroma': define({
    payload: z.strictObject({ clipId: z.string(), chroma: chromaSchema.nullable() }),
    apply: (draft, { clipId, chroma }) => {
      const clip = editableClip(draft, clipId)?.clip;
      if (clip?.kind !== 'media') return;
      if (clip.chroma && chroma) assignDefined(clip.chroma, chroma);
      else clip.chroma = chroma;
    },
  }),
  /** Una lista vacía devuelve el canal a su sitio. */
  'clips.setCurve': define({
    payload: z.strictObject({
      clipId: z.string(),
      channel: curvesSchema.keyof(),
      points: curvePointsSchema,
    }),
    apply: (draft, { clipId, channel, points }) => {
      const clip = editableClip(draft, clipId)?.clip;
      if (!clip || JSON.stringify(clip.curves[channel]) === JSON.stringify(points)) return;
      clip.curves[channel] = points;
    },
  }),
  /** Sustituye color, curvas y los efectos de aspecto. Los demás efectos se conservan. */
  'clips.applyFilter': define({
    payload: z.strictObject({ clipId: z.string(), filter: z.enum(FILTER_NAMES).nullable() }),
    apply: (draft, { clipId, filter }) => {
      const clip = editableClip(draft, clipId)?.clip;
      if (!clip || currentFilter(clip) === filter) return;
      Object.assign(clip, filterLook(filter, current(clip).effects));
    },
  }),
  /** `null` la quita. */
  'clips.setLut': define({
    payload: z.strictObject({ clipId: z.string(), lut: clipLutSchema.nullable() }),
    apply: (draft, { clipId, lut }) => {
      const clip = editableClip(draft, clipId)?.clip;
      if (!clip) return;
      if (lut && clip.lut) Object.assign(clip.lut, lut);
      else if (lut) clip.lut = lut;
      else Reflect.deleteProperty(clip, 'lut');
    },
  }),
  'luts.add': define({
    payload: lutSchema,
    apply: (draft, lut) => {
      const luts = (draft.luts ??= []);
      if (luts.length < MAX_LUTS && !luts.some(({ id }) => id === lut.id)) luts.push(lut);
    },
  }),
  /** Se quita también de los clips que la usan. */
  'luts.remove': define({
    payload: z.strictObject({ id: z.string() }),
    apply: (draft, { id }) => {
      const index = draft.luts?.findIndex((lut) => lut.id === id) ?? -1;
      if (index === -1) return;
      draft.luts?.splice(index, 1);
      for (const clip of draft.tracks.flatMap((track) => track.clips)) {
        if (clip.lut?.id === id) Reflect.deleteProperty(clip, 'lut');
      }
    },
  }),
  'clips.setTextAnimation': define({
    payload: z.strictObject({
      clipId: z.string(),
      edge: z.enum(['in', 'out']),
      animation: textAnimationSchema.nullable(),
    }),
    apply: (draft, { clipId, edge, animation }) => {
      const clip = editableClip(draft, clipId)?.clip;
      // Una imagen no se puede escribir letra a letra.
      if (!clip || (clip.kind === 'media' && animation?.type === 'type')) return;
      const existing = clip.animation[edge];
      if (existing && animation) Object.assign(existing, animation);
      else Object.assign(clip.animation, { [edge]: animation });
    },
  }),
  /** Alargar un fundido no invade el otro: se detiene donde empieza. */
  'clips.setFade': define({
    payload: z.strictObject({
      clipId: z.string(),
      edge: z.enum(['fadeIn', 'fadeOut']),
      duration: z.int().nonnegative(),
    }),
    apply: (draft, { clipId, edge, duration }) => {
      const clip = editableClip(draft, clipId)?.clip;
      if (clip?.kind !== 'media') return;
      const other = clip.audio[edge === 'fadeIn' ? 'fadeOut' : 'fadeIn'];
      const wanted = snapToFrame(duration, draft.settings.frameRate);
      clip.audio[edge] = Math.min(wanted, clip.duration - other);
    },
  }),
  'clips.setText': define({
    payload: z.strictObject({ clipId: z.string(), changes: textStyleSchema.partial() }),
    apply: (draft, { clipId, changes }) => {
      const clip = editableClip(draft, clipId)?.clip;
      if (clip?.kind === 'text') assignDefined(clip.text, changes);
    },
  }),
  /** Devuelve una sección a sus valores de partida, keyframes incluidos. El texto escrito se conserva. */
  'clips.reset': define({
    payload: z.strictObject({ clipId: z.string(), section: clipSectionSchema }),
    apply: (draft, { clipId, section }) => {
      const clip = editableClip(draft, clipId)?.clip;
      if (clip) RESETS[section](clip);
    },
  }),
};

const OPPOSITE: Record<keyof Crop, keyof Crop> = {
  left: 'right',
  right: 'left',
  top: 'bottom',
  bottom: 'top',
};

function assignDefined<T extends object>(
  target: T,
  changes: { [K in keyof T]?: T[K] | undefined },
) {
  for (const [key, value] of Object.entries(changes)) {
    if (value !== undefined) Object.assign(target, { [key]: value });
  }
}

const RESETS: Record<ClipSection, (clip: Draft<Clip>) => void> = {
  transform: (clip) => {
    Object.assign(clip.transform, IDENTITY_TRANSFORM);
    clip.blend = 'normal';
    dropKeyframes(clip, ['x', 'y', 'scale', 'rotation', 'opacity']);
  },
  framing: (clip) => {
    if (clip.kind !== 'media') return;
    const { crop, ...rest } = neutralFraming();
    Object.assign(clip.framing, rest);
    Object.assign(clip.framing.crop, crop);
  },
  curves: (clip) => {
    clip.curves = neutralCurves();
  },
  animation: (clip) => {
    Object.assign(clip.animation, { in: null, out: null });
  },
  color: (clip) => {
    Object.assign(clip.color, NEUTRAL_COLOR);
  },
  effects: (clip) => {
    if (clip.effects.length > 0) clip.effects = [];
  },
  audio: (clip) => {
    if (clip.kind !== 'media') return;
    Object.assign(clip.audio, DEFAULT_AUDIO);
    dropKeyframes(clip, ['volume']);
  },
  text: (clip) => {
    if (clip.kind !== 'text') return;
    Object.assign(clip.text, { ...DEFAULT_TEXT, content: clip.text.content });
  },
};

function dropKeyframes(clip: Draft<Clip>, names: readonly AnimatableProperty[]): void {
  for (const name of names) {
    if (clip.keyframes[name]) Reflect.deleteProperty(clip.keyframes, name);
  }
}

function setBase(clip: Draft<Clip>, name: AnimatableProperty, value: number): void {
  if (name !== 'volume') clip.transform[name] = value;
  else if (clip.kind === 'media') clip.audio.volume = value;
}

function findKeyframe(
  draft: ProjectDocument,
  clip: Draft<Clip>,
  name: AnimatableProperty,
  time: number,
): Draft<Keyframe> | undefined {
  const { frameRate } = draft.settings;
  const relative = snapToFrame(time, frameRate) - clip.start;
  const list = clip.keyframes[name];
  return list?.[keyframeIndexAt(list, relative, frameDuration(frameRate))];
}

function setKeyframe(
  draft: ProjectDocument,
  clip: Draft<Clip>,
  name: AnimatableProperty,
  time: number,
  value: number,
): void {
  const existing = findKeyframe(draft, clip, name, time);
  if (existing) {
    existing.value = value;
    return;
  }
  const relative = snapToFrame(time, draft.settings.frameRate) - clip.start;
  const list = clip.keyframes[name] ?? [];
  // Sigue la curva del tramo en el que cae.
  const curve = list.findLast((item) => item.time < relative)?.curve ?? 'linear';
  clip.keyframes[name] = [...list, { time: relative, value, curve }].sort(
    (a, b) => a.time - b.time,
  );
}
