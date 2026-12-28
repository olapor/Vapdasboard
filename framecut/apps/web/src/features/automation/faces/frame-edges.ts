import type { Spot } from './camera';

/** Rectángulo en fracciones de la imagen. */
export interface Box {
  left: number;
  top: number;
  right: number;
  bottom: number;
}

export interface EdgeMap {
  add: (luma: Float32Array) => void;
  /** El recuadro que rodea a esa cara, si tiene bordes rectos que no se mueven. */
  boxAround: (face: Spot) => Box | undefined;
}

/** Un borde de verdad destaca esto sobre lo que hay a su alrededor, y mide al menos esto de 0 a 255. */
const STANDS_OUT = 2.5;
const LEAST = 7;

/**
 * Suma los contrastes de muchos fotogramas: los del juego cambian de sitio y se compensan, y los del marco de
 * la cámara siempre caen en la misma línea.
 */
export function createEdgeMap(width: number, height: number): EdgeMap {
  const across = new Float32Array(width * height);
  const down = new Float32Array(width * height);
  let frames = 0;

  /** Contraste medio de una línea, entre dos puntos de ella. */
  const strength = (vertical: boolean, line: number, from: number, to: number) => {
    let sum = 0;
    for (let at = from; at < to; at++) {
      sum += (vertical ? across[at * width + line] : down[line * width + at]) ?? 0;
    }
    return sum / Math.max(1, to - from) / Math.max(1, frames);
  };
  /** La línea más marcada de un tramo, si destaca. */
  const find = (vertical: boolean, low: number, high: number, from: number, to: number) => {
    const lines = Array.from({ length: Math.max(0, high - low) }, (_, index) => low + index);
    const values = lines.map((line) => strength(vertical, line, from, to));
    const usual = [...values].sort((a, b) => a - b)[Math.floor(values.length / 2)] ?? 0;
    const best = values.reduce(
      (top, value, index) => (value > (values[top] ?? 0) ? index : top),
      0,
    );
    const value = values[best] ?? 0;
    return value >= LEAST && value >= usual * STANDS_OUT ? lines[best] : undefined;
  };

  return {
    add(luma) {
      frames++;
      for (let y = 1; y < height; y++) {
        for (let x = 1; x < width; x++) {
          const at = y * width + x;
          const value = luma[at] ?? 0;
          across[at] = (across[at] ?? 0) + Math.abs(value - (luma[at - 1] ?? 0));
          down[at] = (down[at] ?? 0) + Math.abs(value - (luma[at - width] ?? 0));
        }
      }
    },
    boxAround(face) {
      const tall = (face.width * width * 1.25) / height;
      const [x0, x1] = [face.x - face.width / 2, face.x + face.width / 2];
      const [y0, y1] = [face.y - tall / 2, face.y + tall / 2];
      const column = (value: number) => Math.round(Math.min(1, Math.max(0, value)) * (width - 1));
      const row = (value: number) => Math.round(Math.min(1, Math.max(0, value)) * (height - 1));
      const [rows, columns] = [[row(y0), row(y1)] as const, [column(x0), column(x1)] as const];
      const reach = face.width * 4;
      const left = find(true, column(x0 - reach) + 1, column(x0), ...rows);
      const right = find(true, column(x1) + 1, column(x1 + reach), ...rows);
      const high = (reach * width) / height;
      const top = find(false, row(y0 - high) + 1, row(y0), ...columns);
      const bottom = find(false, row(y1) + 1, row(y1 + high), ...columns);
      // Pegada a un lado de la imagen no tiene borde ahí. Con menos de dos, no es un recuadro.
      if ([left, right, top, bottom].filter((line) => line !== undefined).length < 2) {
        return undefined;
      }
      const margin = 1.5;
      const box = {
        left: left === undefined ? 0 : (left + margin) / width,
        right: right === undefined ? 1 : (right - margin) / width,
        top: top === undefined ? 0 : (top + margin) / height,
        bottom: bottom === undefined ? 1 : (bottom - margin) / height,
      };
      // Sin el borde de un lado, el recuadro no puede llegar al otro extremo de la imagen.
      const fits = box.right - box.left < 0.6 && box.bottom - box.top < 0.75;
      return fits ? box : undefined;
    },
  };
}
