import { FLICKS_PER_SECOND, frameDuration } from '@framecut/core';
import type { FrameRate } from '@framecut/core';

/** Escala de la timeline, en píxeles por segundo. */
export const MIN_ZOOM = 1;
export const DEFAULT_ZOOM = 60;
export const ZOOM_STEP = 1.5;
/** Al máximo, un fotograma mide 40 px: suficiente para acertar con el dedo. */
export const maxZoom = (rate: FrameRate) => (40 * rate.num) / rate.den;

export const toPixels = (flicks: number, zoom: number) => (flicks / FLICKS_PER_SECOND) * zoom;
export const toFlicks = (pixels: number, zoom: number) =>
  Math.round((pixels / zoom) * FLICKS_PER_SECOND);

const SECOND_STEPS = [1, 2, 5, 10, 15, 30, 60, 120, 300, 600, 900, 1800, 3600];
const FRAME_STEPS = [1, 2, 5, 10];

/** Menor separación «redonda» entre marcas de la regla que deja sitio para sus etiquetas. */
export function rulerStep(zoom: number, rate: FrameRate, minPixels = 96): number {
  const steps = [
    ...FRAME_STEPS.map((frames) => frames * frameDuration(rate)),
    ...SECOND_STEPS.map((s) => Math.round((s * rate.num) / rate.den) * frameDuration(rate)),
  ];
  return steps.find((step) => toPixels(step, zoom) >= minPixels) ?? steps.at(-1) ?? 1;
}

/**
 * Corrige un desplazamiento para que algún borde coincida con un punto de interés cercano. Devuelve
 * el desplazamiento original si no hay ninguno a menos de `threshold`.
 */
export function snapDelta(
  delta: number,
  edges: readonly number[],
  targets: readonly number[],
  threshold: number,
): number {
  let best = delta;
  let distance = threshold;
  for (const edge of edges) {
    for (const target of targets) {
      const gap = Math.abs(target - (edge + delta));
      if (gap < distance) {
        distance = gap;
        best = target - edge;
      }
    }
  }
  return best;
}
