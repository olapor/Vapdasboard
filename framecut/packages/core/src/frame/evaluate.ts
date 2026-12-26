import { clipEnd } from '../project/clip';
import type { Clip, MediaClip } from '../project/clip';
import { valueAt } from '../project/keyframes';
import type { ProjectDocument, Track } from '../project/schema';
import { transitionWindow } from '../project/transition';
import type { FrameRate } from '../time';
import { neutralFraming } from './graph';
import type { ClipLayer, FrameGraph, FrameLayer, LayerSource } from './graph';
import { activeHighlight } from './spoken-word';
import { STILL, textMotion } from './text-motion';

/** Qué se ve en un instante. Función pura: mismo documento y tiempo, misma imagen. */
export function evaluate(document: ProjectDocument, time: number): FrameGraph {
  const { width, height, background } = document.settings;
  const layers = document.tracks
    .filter((track) => track.kind !== 'audio' && !track.hidden)
    .flatMap((track) => trackLayer(document, track, time) ?? []);
  return { width, height, background, layers };
}

function trackLayer(document: ProjectDocument, track: Track, time: number): FrameLayer | undefined {
  const active = activeTransition(track, time, document.settings.frameRate);
  if (active) {
    const from = clipLayer(document, active.from, time);
    const to = clipLayer(document, active.to, time);
    const { type, progress } = active;
    if (from && to) return { kind: 'transition', type, progress, from, to };
  }
  const clip = track.clips.find((item) => item.start <= time && clipEnd(item) > time);
  return clip && clipLayer(document, clip, time);
}

function activeTransition(track: Track, time: number, rate: FrameRate) {
  for (const { from: fromId, type, duration } of track.transitions) {
    const index = track.clips.findIndex((clip) => clip.id === fromId);
    const from = track.clips[index];
    const to = track.clips[index + 1];
    if (!from || !to) continue;
    const { start, end } = transitionWindow(to.start, duration, rate);
    if (time >= start && time < end) return { from, to, type, progress: (time - start) / duration };
  }
  return undefined;
}

function clipLayer(document: ProjectDocument, clip: Clip, time: number): ClipLayer | undefined {
  const source = layerSource(document, clip, time);
  if (!source) return undefined;
  const motion = clip.kind === 'text' ? textMotion(clip, time) : STILL;
  const at = (property: 'x' | 'y' | 'scale' | 'rotation' | 'opacity') =>
    valueAt(clip, property, time);
  return {
    kind: 'clip',
    clipId: clip.id,
    source,
    transform: {
      x: at('x') + motion.x,
      y: at('y') + motion.y,
      scale: at('scale') * motion.scale,
      rotation: at('rotation'),
      opacity: at('opacity') * motion.opacity,
    },
    framing: clip.kind === 'media' ? clip.framing : neutralFraming(),
    chroma: clip.kind === 'media' ? clip.chroma : null,
    color: clip.color,
    curves: clip.curves,
    effects: clip.effects,
    blend: clip.blend,
  };
}

function layerSource(document: ProjectDocument, clip: Clip, time: number): LayerSource | undefined {
  if (clip.kind === 'text') {
    const highlight = activeHighlight(clip, time);
    const { reveal } = textMotion(clip, time);
    return { kind: 'text', text: clip.text, reveal, ...(highlight && { highlight }) };
  }
  const asset = document.assets[clip.assetId];
  if (!asset || asset.kind === 'audio') return undefined;
  if (asset.kind === 'image') return { kind: 'image', assetId: asset.id };
  // Durante una transición se pide material de fuera del clip. Si el original no lo tiene, se queda
  // congelado en su primer o su último fotograma.
  const available = Math.min(asset.duration - 1, Math.max(0, sourceTime(clip, time)));
  return { kind: 'video', assetId: asset.id, time: available };
}

/** Instante del original que suena o se ve en un instante de la timeline. */
export function sourceTime(
  clip: Pick<MediaClip, 'start' | 'sourceIn' | 'speed'>,
  time: number,
): number {
  return clip.sourceIn + Math.round((time - clip.start) * clip.speed);
}
