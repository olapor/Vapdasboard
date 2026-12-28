import type { ShapeElement } from '@framecut/core';
import { ellipse, heart, star } from './paths';
import type { Drawing } from './paths';

interface Shape {
  width: number;
  height: number;
  d: string;
  /** Tamaño con el que se añade, respecto al proyecto. */
  scale?: number;
}

/** Contornos cerrados, para que el relleno y el borde valgan en todos. */
const SHAPES = {
  rectangle: { width: 160, height: 100, d: 'M0 0H160V100H0Z' },
  rounded: {
    width: 160,
    height: 100,
    d: 'M24 0H136A24 24 0 0 1 160 24V76A24 24 0 0 1 136 100H24A24 24 0 0 1 0 76V24A24 24 0 0 1 24 0Z',
  },
  circle: { width: 100, height: 100, d: ellipse(50, 50, 50) },
  ring: {
    width: 100,
    height: 100,
    d: `${ellipse(50, 50, 50)}M16 50A34 34 0 1 0 84 50A34 34 0 1 0 16 50Z`,
  },
  frame: {
    width: 160,
    height: 90,
    d: 'M0 0H160V90H0ZM6 6V84H154V6Z',
    scale: 0.9,
  },
  triangle: { width: 100, height: 88, d: 'M50 0L100 88H0Z' },
  diamond: { width: 100, height: 100, d: 'M50 0L100 50L50 100L0 50Z' },
  hexagon: { width: 100, height: 88, d: 'M25 0H75L100 44L75 88H25L0 44Z' },
  star: { width: 100, height: 96, d: star(50, 52, 5, 52, 21) },
  burst: { width: 100, height: 100, d: star(50, 50, 14, 50, 38) },
  heart: { width: 100, height: 92, d: heart(50, 46, 50) },
  line: {
    width: 300,
    height: 8,
    d: 'M4 0H296A4 4 0 0 1 296 8H4A4 4 0 0 1 4 0Z',
    scale: 0.5,
  },
  arrow: { width: 200, height: 90, d: 'M0 31H126V0L200 45L126 90V59H0Z' },
  'double-arrow': {
    width: 200,
    height: 90,
    d: 'M0 45L62 0V31H138V0L200 45L138 90V59H62V90Z',
  },
  speech: {
    width: 160,
    height: 118,
    d: 'M22 0H138A22 22 0 0 1 160 22V68A22 22 0 0 1 138 90H72L38 118V90H22A22 22 0 0 1 0 68V22A22 22 0 0 1 22 0Z',
  },
  thought: {
    width: 160,
    height: 122,
    d: `M38 92A25 25 0 0 1 20 48A30 30 0 0 1 66 16A34 34 0 0 1 124 22A27 27 0 0 1 142 70A24 24 0 0 1 110 92Z${ellipse(40, 105, 8)}${ellipse(22, 116, 5)}`,
  },
  ribbon: { width: 200, height: 60, d: 'M0 0H200L178 30L200 60H0L22 30Z', scale: 0.5 },
  check: { width: 100, height: 78, d: 'M0 42L14 28L36 50L86 0L100 14L36 78Z' },
  cross: {
    width: 90,
    height: 90,
    d: 'M15 0L45 30L75 0L90 15L60 45L90 75L75 90L45 60L15 90L0 75L30 45L0 15Z',
  },
} satisfies Record<string, Shape>;

export type ShapeName = keyof typeof SHAPES;
export const SHAPE_NAMES = Object.keys(SHAPES) as ShapeName[];

const shapeOf = (name: string): Shape | undefined =>
  Object.hasOwn(SHAPES, name) ? SHAPES[name as ShapeName] : undefined;

const DEFAULT_SCALE = 0.35;
export const shapeScale = (name: string) => shapeOf(name)?.scale ?? DEFAULT_SCALE;

/** `undefined` si la forma es de una versión posterior. */
export function shapeDrawing(element: ShapeElement): Drawing | undefined {
  const shape = shapeOf(element.name);
  if (!shape) return undefined;
  const { width, height, d } = shape;
  const { fill, stroke, strokeWidth } = element;
  return {
    width,
    height,
    strokes: [
      {
        d,
        ...(fill && { fill }),
        ...(stroke && strokeWidth > 0 && { stroke, width: strokeWidth * 100 }),
      },
    ],
  };
}
