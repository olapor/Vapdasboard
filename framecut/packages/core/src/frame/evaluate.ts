import { clipEnd } from '../project/clip';
import type { Clip } from '../project/clip';
import type { ProjectDocument } from '../project/schema';
import { IDENTITY_TRANSFORM, NEUTRAL_COLOR } from './graph';
import type { ClipLayer, FrameGraph } from './graph';

/** Qué se ve en un instante. Función pura: mismo documento y tiempo, misma imagen. */
export function evaluate(document: ProjectDocument, time: number): FrameGraph {
  const { width, height, background } = document.settings;
  const layers = document.tracks
    .filter((track) => track.kind !== 'audio' && !track.hidden)
    .flatMap((track) => {
      const clip = track.clips.find((item) => item.start <= time && clipEnd(item) > time);
      const layer = clip && clipLayer(document, clip, time);
      return layer ? [layer] : [];
    });
  return { width, height, background, layers };
}

function clipLayer(document: ProjectDocument, clip: Clip, time: number): ClipLayer | undefined {
  const asset = document.assets[clip.assetId];
  if (!asset || asset.kind === 'audio') return undefined;
  return {
    kind: 'clip',
    clipId: clip.id,
    source:
      asset.kind === 'image'
        ? { kind: 'image', assetId: asset.id }
        : { kind: 'video', assetId: asset.id, time: sourceTime(clip, time) },
    transform: IDENTITY_TRANSFORM,
    color: NEUTRAL_COLOR,
    effects: [],
  };
}

/** Instante del original que suena o se ve en un instante de la timeline. */
export function sourceTime(clip: Clip, time: number): number {
  return clip.sourceIn + Math.round((time - clip.start) * clip.speed);
}
