interface Point {
  time: number;
  value: number;
}

/** Desviación admitida: medio punto porcentual del volumen, que no se oye. */
const TOLERANCE = 0.005;
const MAX_DEPTH = 6;

/**
 * Aproxima una función con segmentos rectos, usando más puntos solo donde se curva. `corners` son los
 * instantes en los que cambia de forma: entre dos seguidos es suave.
 */
export function sampleCurve(
  valueAt: (time: number) => number,
  start: number,
  end: number,
  corners: readonly number[],
): Point[] {
  const inside = corners.filter((time) => time > start && time < end);
  const times = [...new Set([start, ...inside, end])].sort((a, b) => a - b);
  const points = times.map((time) => ({ time, value: valueAt(time) }));
  return simplify(
    points.flatMap((point, index) => {
      const next = points[index + 1];
      return next ? [point, ...between(valueAt, point, next, MAX_DEPTH)] : [point];
    }),
  );
}

function between(
  valueAt: (time: number) => number,
  from: Point,
  to: Point,
  depth: number,
): Point[] {
  if (depth === 0 || isStraight(valueAt, from, to)) return [];
  const time = Math.round((from.time + to.time) / 2);
  const middle = { time, value: valueAt(time) };
  return [
    ...between(valueAt, from, middle, depth - 1),
    middle,
    ...between(valueAt, middle, to, depth - 1),
  ];
}

/** Mirar solo el centro no basta: una curva en forma de S pasa por él igual que la recta. */
function isStraight(valueAt: (time: number) => number, from: Point, to: Point): boolean {
  if (to.time - from.time < 8) return true;
  return [0.25, 0.5, 0.75].every((part) => {
    const time = Math.round(from.time + (to.time - from.time) * part);
    return Math.abs(valueAt(time) - lerp(from, to, time)) <= TOLERANCE;
  });
}

const lerp = (from: Point, to: Point, time: number) =>
  from.value + ((to.value - from.value) * (time - from.time)) / (to.time - from.time);

/** Un tramo constante no necesita puntos intermedios. */
const simplify = (points: Point[]) =>
  points.filter(({ value }, index) => {
    const previous = points[index - 1];
    const next = points[index + 1];
    return !previous || !next || value !== previous.value || value !== next.value;
  });
