import { PROPERTY_RANGES } from '@framecut/core';
import type { Size } from '@framecut/engine';
import { anchorOf, boxBounds, rotate } from './layer-box';
import type { LayerBox, Placement, Point } from './layer-box';

/** Línea del fotograma a la que se ha pegado la capa, en píxeles del proyecto. */
export interface Guide {
  axis: 'x' | 'y';
  at: number;
}

export interface Placed {
  placement: Placement;
  guides: Guide[];
}

export interface PlacementContext {
  frame: Size;
  /** Caja de la capa con una colocación dada. */
  boxOf: (placement: Placement) => LayerBox;
  /** Distancia a la que atrae el imán, en píxeles del proyecto. Cero lo desactiva. */
  tolerance: number;
}

/** Ángulos a los que atrae el imán al girar. */
const ANGLE_STEP = 45;
const ANGLE_TOLERANCE = 4;
/** Por debajo se considera que la capa está exactamente en la línea. */
const TOUCHING = 0.5;

const decimals = (value: number, places: number) =>
  Math.round(value * 10 ** places) / 10 ** places || 0;

/** Sin los decimales que solo aporta la aritmética, y dentro de lo que admite el documento. */
function tidy(placement: Placement): Placement {
  const clamp = (property: keyof Placement, places: number) => {
    const { min, max } = PROPERTY_RANGES[property];
    return Math.min(max, Math.max(min, decimals(placement[property], places)));
  };
  return {
    x: clamp('x', 5),
    y: clamp('y', 5),
    scale: clamp('scale', 5),
    rotation: clamp('rotation', 2),
  };
}

/** Líneas que la caja toca con un borde, o cruza con su centro. */
function touchedGuides(box: LayerBox, frame: Size): Guide[] {
  const { left, right, top, bottom } = boxBounds(box);
  const touching = (axis: Guide['axis'], pairs: readonly (readonly [number, number])[]) =>
    pairs.flatMap(([value, at]) => (Math.abs(value - at) <= TOUCHING ? [{ axis, at }] : []));
  return [
    ...touching('x', [
      [left, 0],
      [box.center.x, frame.width / 2],
      [right, frame.width],
    ]),
    ...touching('y', [
      [top, 0],
      [box.center.y, frame.height / 2],
      [bottom, frame.height],
    ]),
  ];
}

const placed = (placement: Placement, { boxOf, frame, tolerance }: PlacementContext): Placed => {
  const tidied = tidy(placement);
  return {
    placement: tidied,
    guides: tolerance > 0 ? touchedGuides(boxOf(tidied), frame) : [],
  };
};

/** El menor desplazamiento que lleva uno de los valores a su línea, o cero si ninguno está cerca. */
function closest(pairs: readonly (readonly [number, number])[], tolerance: number): number {
  let best = 0;
  let distance = tolerance;
  for (const [value, target] of pairs) {
    if (tolerance > 0 && Math.abs(target - value) <= distance) {
      best = target - value;
      distance = Math.abs(best);
    }
  }
  return best;
}

export function move(start: Placement, delta: Point, context: PlacementContext): Placed {
  const { frame, boxOf, tolerance } = context;
  const free = {
    ...start,
    x: start.x + delta.x / frame.width,
    y: start.y + delta.y / frame.height,
  };
  const box = boxOf(free);
  const { left, right, top, bottom } = boxBounds(box);
  const snapX = closest(
    [
      [box.center.x, frame.width / 2],
      [left, 0],
      [right, frame.width],
    ],
    tolerance,
  );
  const snapY = closest(
    [
      [box.center.y, frame.height / 2],
      [top, 0],
      [bottom, frame.height],
    ],
    tolerance,
  );
  return placed(
    { ...free, x: free.x + snapX / frame.width, y: free.y + snapY / frame.height },
    context,
  );
}

const distance = (a: Point, b: Point) => Math.hypot(a.x - b.x, a.y - b.y);
const direction = (from: Point, to: Point) =>
  (Math.atan2(to.y - from.y, to.x - from.x) * 180) / Math.PI;
/** Diferencia entre dos ángulos por el camino más corto. */
const turn = (degrees: number) => ((((degrees + 180) % 360) + 360) % 360) - 180;

/** Escala que lleva el borde más cercano a uno del fotograma. */
function snapScale(placement: Placement, { frame, boxOf, tolerance }: PlacementContext): number {
  if (tolerance <= 0) return placement.scale;
  const anchor = anchorOf(placement, frame);
  const { left, right, top, bottom } = boxBounds(boxOf(placement));
  let best = placement.scale;
  let nearest = tolerance;
  for (const [edge, target, center] of [
    [left, 0, anchor.x],
    [right, frame.width, anchor.x],
    [top, 0, anchor.y],
    [bottom, frame.height, anchor.y],
  ] as const) {
    // La distancia del ancla a un borde crece en proporción a la escala.
    const reach = edge - center;
    const wanted = (target - center) / reach;
    if (reach === 0 || !(wanted > 0) || Math.abs(target - edge) > nearest) continue;
    nearest = Math.abs(target - edge);
    best = placement.scale * wanted;
  }
  return best;
}

/** Escala desde el centro: el punto que se agarró sigue al puntero. */
export function scale(start: Placement, from: Point, to: Point, context: PlacementContext): Placed {
  const anchor = anchorOf(start, context.frame);
  const ratio = distance(to, anchor) / Math.max(1, distance(from, anchor));
  const free = tidy({ ...start, scale: start.scale * ratio });
  return placed({ ...free, scale: snapScale(free, context) }, context);
}

function snapAngle(rotation: number, tolerance: number): number {
  const nearest = Math.round(rotation / ANGLE_STEP) * ANGLE_STEP;
  return tolerance > 0 && Math.abs(rotation - nearest) <= ANGLE_TOLERANCE ? nearest : rotation;
}

export function spin(start: Placement, from: Point, to: Point, context: PlacementContext): Placed {
  const anchor = anchorOf(start, context.frame);
  const rotation = start.rotation + turn(direction(anchor, to) - direction(anchor, from));
  // Sin guías: girar no mueve el centro, así que no dirían nada nuevo.
  return {
    placement: tidy({ ...start, rotation: snapAngle(rotation, context.tolerance) }),
    guides: [],
  };
}

const middle = (a: Point, b: Point): Point => ({ x: (a.x + b.x) / 2, y: (a.y + b.y) / 2 });

/** Mueve, escala y gira a la vez, como si los dos dedos sujetaran la imagen. */
export function pinch(
  start: Placement,
  from: readonly [Point, Point],
  to: readonly [Point, Point],
  context: PlacementContext,
): Placed {
  const { frame, tolerance } = context;
  const wantedAngle = start.rotation + turn(direction(...to) - direction(...from));
  const { scale: scaled, rotation } = tidy({
    ...start,
    scale: (start.scale * distance(...to)) / Math.max(1, distance(...from)),
    rotation: snapAngle(wantedAngle, tolerance),
  });
  const anchor = anchorOf(start, frame);
  const origin = middle(...from);
  const arm = rotate({ x: anchor.x - origin.x, y: anchor.y - origin.y }, rotation - start.rotation);
  const target = middle(...to);
  const ratio = scaled / start.scale;
  const free: Placement = {
    scale: scaled,
    rotation,
    x: (target.x + arm.x * ratio) / frame.width - 0.5,
    y: (target.y + arm.y * ratio) / frame.height - 0.5,
  };
  return move(free, { x: 0, y: 0 }, context);
}
