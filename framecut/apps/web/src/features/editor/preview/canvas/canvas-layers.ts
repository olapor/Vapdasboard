import { clipContains, evaluate, findClip } from '@framecut/core';
import type { Clip, ClipLayer, ProjectDocument, Track } from '@framecut/core';
import { contain } from '@framecut/engine';
import type { Size } from '@framecut/engine';
import { boxContains, layerBox } from './layer-box';
import type { LayerBox, Placement, Point } from './layer-box';
import { measureText } from './measure-text';

/** Una capa visible en el monitor, con la caja que ocupa. */
export interface CanvasLayer {
  clip: Clip;
  track: Track;
  /** Con los keyframes ya aplicados. */
  placement: Placement;
  box: LayerBox;
  /** Caja que tendría con otra colocación. */
  boxOf: (placement: Placement) => LayerBox;
}

/** Tamaño de una capa a escala 1. */
function layerSize({ source }: ClipLayer, document: ProjectDocument): Size | undefined {
  const { settings, assets } = document;
  if (source.kind === 'text') return measureText(source.text, settings);
  const asset = assets[source.assetId];
  return asset && 'width' in asset ? contain(asset, settings) : undefined;
}

/** Lo que se ve en un instante, de abajo arriba. En una transición, el clip al que le toca ese momento. */
export function canvasLayers(document: ProjectDocument, time: number): CanvasLayer[] {
  return evaluate(document, time)
    .layers.flatMap((layer) => (layer.kind === 'clip' ? [layer] : [layer.from, layer.to]))
    .flatMap((layer) => {
      const found = findClip(document, layer.clipId);
      const size = layerSize(layer, document);
      if (!found || !size || !clipContains(found.clip, time)) return [];
      const { x, y, scale, rotation } = layer.transform;
      const placement = { x, y, scale, rotation };
      const boxOf = (other: Placement) => layerBox(size, other, document.settings);
      return [{ clip: found.clip, track: found.track, placement, boxOf, box: boxOf(placement) }];
    });
}

/** La capa de más arriba en un punto. Las bloqueadas dejan pasar a la que tienen debajo. */
export const layerAt = (
  layers: readonly CanvasLayer[],
  point: Point,
  margin: number,
): CanvasLayer | undefined =>
  layers.findLast(({ track, box }) => !track.locked && boxContains(box, point, margin));
