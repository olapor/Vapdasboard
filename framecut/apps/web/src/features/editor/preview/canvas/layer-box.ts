import type { LayerTransform } from '@framecut/core';
import type { Size } from '@framecut/engine';

/*
 * Dónde queda una capa sobre el fotograma. Todo en píxeles del proyecto. Es el único sitio que sabe cómo
 * se traduce una transformación a una caja: los gestos trabajan con la caja ya hecha, así que un recorte o
 * un modo de ajuste nuevo solo tienen que tocar `layerBox` y el tamaño que recibe.
 */

export interface Point {
  x: number;
  y: number;
}

export type Placement = Pick<LayerTransform, 'x' | 'y' | 'scale' | 'rotation'>;

export interface LayerBox {
  center: Point;
  /** Ya multiplicados por la escala. */
  width: number;
  height: number;
  /** Grados, en el sentido de las agujas del reloj. */
  rotation: number;
}

export interface Bounds {
  left: number;
  top: number;
  right: number;
  bottom: number;
}

/** Punto alrededor del que se escala y se gira. */
export const anchorOf = ({ x, y }: Pick<Placement, 'x' | 'y'>, frame: Size): Point => ({
  x: (0.5 + x) * frame.width,
  y: (0.5 + y) * frame.height,
});

/** `size` es lo que mide la capa a escala 1. */
export function layerBox(size: Size, placement: Placement, frame: Size): LayerBox {
  return {
    center: anchorOf(placement, frame),
    width: size.width * placement.scale,
    height: size.height * placement.scale,
    rotation: placement.rotation,
  };
}

const radians = (degrees: number) => (degrees * Math.PI) / 180;

export function rotate({ x, y }: Point, degrees: number): Point {
  const cos = Math.cos(radians(degrees));
  const sin = Math.sin(radians(degrees));
  return { x: x * cos - y * sin, y: x * sin + y * cos };
}

/** Un punto de la caja, con (0, 0) en el centro y ±0,5 en los bordes, antes de girarla. */
export function pointInBox(box: LayerBox, u: number, v: number): Point {
  const offset = rotate({ x: u * box.width, y: v * box.height }, box.rotation);
  return { x: box.center.x + offset.x, y: box.center.y + offset.y };
}

export function boxContains(box: LayerBox, point: Point, margin = 0): boolean {
  const local = rotate({ x: point.x - box.center.x, y: point.y - box.center.y }, -box.rotation);
  return (
    Math.abs(local.x) <= box.width / 2 + margin && Math.abs(local.y) <= box.height / 2 + margin
  );
}

/** El menor rectángulo sin girar que la contiene. */
export function boxBounds({ center, width, height, rotation }: LayerBox): Bounds {
  const cos = Math.abs(Math.cos(radians(rotation)));
  const sin = Math.abs(Math.sin(radians(rotation)));
  const halfWidth = (width * cos + height * sin) / 2;
  const halfHeight = (width * sin + height * cos) / 2;
  return {
    left: center.x - halfWidth,
    top: center.y - halfHeight,
    right: center.x + halfWidth,
    bottom: center.y + halfHeight,
  };
}
