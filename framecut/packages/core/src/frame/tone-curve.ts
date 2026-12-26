import type { CurvePoint } from './graph';

/**
 * Valores de salida de una curva, repartidos por igual entre 0 y 1. Pasa por todos los puntos sin
 * inventar subidas ni bajadas entre ellos (Fritsch–Carlson): un tono nunca se invierte sin querer.
 */
export function curveTable(points: readonly CurvePoint[], length: number): number[] {
  const inputs = Array.from({ length }, (_, index) => index / (length - 1));
  const [first, last] = [points[0], points.at(-1)];
  if (!first || !last || points.length < 2) return inputs;
  const slopes = tangents(points);
  let segment = 0;
  return inputs.map((x) => {
    if (x <= first.x) return first.y;
    if (x >= last.x) return last.y;
    while ((points[segment + 1]?.x ?? 1) < x) segment++;
    const from = points[segment] ?? first;
    const to = points[segment + 1] ?? last;
    const width = to.x - from.x;
    const t = (x - from.x) / width;
    const y =
      from.y * (2 * t ** 3 - 3 * t ** 2 + 1) +
      to.y * (3 * t ** 2 - 2 * t ** 3) +
      (slopes[segment] ?? 0) * width * (t ** 3 - 2 * t ** 2 + t) +
      (slopes[segment + 1] ?? 0) * width * (t ** 3 - t ** 2);
    return Math.min(1, Math.max(0, y));
  });
}

/** Pendiente en cada punto. */
function tangents(points: readonly CurvePoint[]): number[] {
  const steps = points.slice(1).map((to, index) => {
    const from = points[index] ?? to;
    return (to.y - from.y) / (to.x - from.x);
  });
  return points.map((_, index) => {
    const [before, after] = [steps[index - 1], steps[index]];
    if (before === undefined || after === undefined) return before ?? after ?? 0;
    if (before * after <= 0) return 0;
    // Media armónica: nunca supera el triple de la menor, que es el límite para no pasarse.
    return (2 * before * after) / (before + after);
  });
}
