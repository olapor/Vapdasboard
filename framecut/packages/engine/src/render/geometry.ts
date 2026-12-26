import type { Framing, LayerTransform } from '@framecut/core';

export interface Size {
  width: number;
  height: number;
}

/** Matriz 3×3 por columnas, como las espera WebGL. */
export type Matrix = readonly number[];

export type QuarterTurn = 0 | 90 | 180 | 270;

/** Lleva la capa, con coordenadas de 0 a 1 y origen arriba a la izquierda, al espacio de recorte. */
export function layerMatrix(size: Size, transform: LayerTransform, output: Size): Matrix {
  const angle = (transform.rotation * Math.PI) / 180;
  const cos = Math.cos(angle);
  const sin = Math.sin(angle);
  const width = size.width * transform.scale;
  const height = size.height * transform.scale;
  const centerX = (0.5 + transform.x) * output.width;
  const centerY = (0.5 + transform.y) * output.height;
  const left = centerX - (cos * width - sin * height) / 2;
  const top = centerY - (sin * width + cos * height) / 2;
  const toX = 2 / output.width;
  const toY = -2 / output.height;
  return [
    ...[cos * width * toX, sin * width * toY, 0],
    ...[-sin * height * toX, cos * height * toY, 0],
    ...[left * toX - 1, top * toY + 1, 1],
  ];
}

/** Toda la superficie de destino. */
export const FULL_FRAME: Matrix = [2, 0, 0, 0, -2, 0, -1, 1, 1];

/**
 * De la imagen tal como se ve a la imagen tal como está guardada. Los móviles graban siempre
 * apaisado y anotan el giro; aplicarlo aquí evita copiar cada fotograma.
 */
export function orientationMatrix(rotation: QuarterTurn, flip: boolean): Matrix {
  const [a, b, c, d, e, f] = QUARTER_TURNS[rotation];
  // Al guardarse, primero se gira y luego se voltea: aquí se deshace en orden inverso.
  return flip ? [-a, -b, 0, c, d, 0, e + a, f + b, 1] : [a, b, 0, c, d, 0, e, f, 1];
}

/**
 * De la capa ya recortada y volteada a la imagen guardada: primero se deshace el recorte, después el
 * volteo y por último el giro de origen.
 */
export function sourceMatrix(
  rotation: QuarterTurn,
  flip: boolean,
  { crop, flipX, flipY }: Pick<Framing, 'crop' | 'flipX' | 'flipY'>,
): Matrix {
  const [a = 0, b = 0, , c = 0, d = 0, , e = 0, f = 0] = orientationMatrix(rotation, flip);
  const width = (1 - crop.left - crop.right) * (flipX ? -1 : 1);
  const height = (1 - crop.top - crop.bottom) * (flipY ? -1 : 1);
  const x = flipX ? 1 - crop.left : crop.left;
  const y = flipY ? 1 - crop.top : crop.top;
  return [
    ...[a * width, b * width, 0],
    ...[c * height, d * height, 0],
    ...[a * x + c * y + e, b * x + d * y + f, 1],
  ];
}

const QUARTER_TURNS: Record<
  QuarterTurn,
  readonly [number, number, number, number, number, number]
> = {
  0: [1, 0, 0, 1, 0, 0],
  90: [0, -1, 1, 0, 0, 1],
  180: [-1, 0, 0, -1, 1, 1],
  270: [0, 1, -1, 0, 1, 0],
};

/** Tamaño en píxeles de la superficie donde se aplican los efectos de una capa. */
export function effectSize(size: Size, scale: number, limit: number): Size {
  const longest = Math.max(size.width, size.height) * scale;
  const factor = scale * Math.min(1, limit / longest);
  return {
    width: Math.max(1, Math.round(size.width * factor)),
    height: Math.max(1, Math.round(size.height * factor)),
  };
}
