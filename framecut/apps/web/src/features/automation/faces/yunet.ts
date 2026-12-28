/** Lado de la imagen que espera el modelo, y separación entre sus celdas en cada escala. */
export const INPUT_SIDE = 640;
const STRIDES = [8, 16, 32] as const;
const MIN_SCORE = 0.6;
const MAX_OVERLAP = 0.3;

export interface Point {
  x: number;
  y: number;
}

/** En píxeles de la imagen que se le ha dado al modelo. */
export interface RawFace {
  /** Centro. */
  x: number;
  y: number;
  width: number;
  height: number;
  score: number;
  eyes: [Point, Point];
  mouth: [Point, Point];
}

export type Outputs = Readonly<Record<string, { data: unknown } | undefined>>;

/** De una imagen RGBA a lo que espera el modelo: planos de azul, verde y rojo, sin escalar. */
export function toInput({ data, width, height }: ImageData): Float32Array {
  const plane = INPUT_SIDE * INPUT_SIDE;
  const input = new Float32Array(plane * 3);
  for (let y = 0; y < Math.min(height, INPUT_SIDE); y++) {
    for (let x = 0; x < Math.min(width, INPUT_SIDE); x++) {
      const from = (y * width + x) * 4;
      const to = y * INPUT_SIDE + x;
      input[to] = data[from + 2] ?? 0;
      input[to + plane] = data[from + 1] ?? 0;
      input[to + 2 * plane] = data[from] ?? 0;
    }
  }
  return input;
}

const overlap = (a: RawFace, b: RawFace) => {
  const span = (p: number, q: number, sizeP: number, sizeQ: number) =>
    Math.max(0, Math.min(p + sizeP / 2, q + sizeQ / 2) - Math.max(p - sizeP / 2, q - sizeQ / 2));
  const shared = span(a.x, b.x, a.width, b.width) * span(a.y, b.y, a.height, b.height);
  return shared / (a.width * a.height + b.width * b.height - shared);
};

/** Lee las salidas del modelo y se queda con una caja por cara, de la más segura a la menos. */
export function decodeFaces(outputs: Outputs): RawFace[] {
  const read = (name: string) => outputs[name]?.data as Float32Array;
  const found: RawFace[] = [];
  for (const stride of STRIDES) {
    const [classes, objects] = [read(`cls_${stride}`), read(`obj_${stride}`)];
    const [boxes, points] = [read(`bbox_${stride}`), read(`kps_${stride}`)];
    const columns = INPUT_SIDE / stride;
    for (let cell = 0; cell < columns * columns; cell++) {
      const clamp = (value = 0) => Math.min(1, Math.max(0, value));
      const score = Math.sqrt(clamp(classes[cell]) * clamp(objects[cell]));
      if (score < MIN_SCORE) continue;
      const column = cell % columns;
      const row = Math.floor(cell / columns);
      const box = (index: number) => boxes[cell * 4 + index] ?? 0;
      const point = (index: number): Point => ({
        x: ((points[cell * 10 + index * 2] ?? 0) + column) * stride,
        y: ((points[cell * 10 + index * 2 + 1] ?? 0) + row) * stride,
      });
      found.push({
        x: (column + box(0)) * stride,
        y: (row + box(1)) * stride,
        width: Math.exp(box(2)) * stride,
        height: Math.exp(box(3)) * stride,
        score,
        eyes: [point(0), point(1)],
        mouth: [point(3), point(4)],
      });
    }
  }
  const faces: RawFace[] = [];
  for (const face of found.sort((a, b) => b.score - a.score)) {
    if (faces.every((other) => overlap(face, other) < MAX_OVERLAP)) faces.push(face);
  }
  return faces;
}
