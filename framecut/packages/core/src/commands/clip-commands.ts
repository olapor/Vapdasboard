import type { Draft } from 'immer';
import { z } from 'zod';
import { IDENTITY_TRANSFORM, NEUTRAL_COLOR } from '../frame/graph';
import {
  animatablePropertySchema,
  clipAudioSchema,
  colorSchema,
  curveSchema,
  DEFAULT_AUDIO,
  DEFAULT_TEXT,
  effectSchema,
  effectTypeSchema,
  textStyleSchema,
  transformSchema,
} from '../project/clip';
import type { AnimatableProperty, Clip, Keyframe } from '../project/clip';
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

export const clipSectionSchema = z.enum(['transform', 'color', 'effects', 'audio', 'text']);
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
    dropKeyframes(clip, ['x', 'y', 'scale', 'rotation', 'opacity']);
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
