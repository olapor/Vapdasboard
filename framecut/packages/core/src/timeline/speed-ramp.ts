import type { MediaClip, SpeedPoint } from '../project/clip';

/** A qué ritmo avanza un clip por su original. Con curva, `speed` es 1 y no se usa. */
export type Pace = Pick<MediaClip, 'speed' | 'ramp'>;

/** Por debajo, el tramo se trata como de velocidad constante: la fórmula dividiría por casi nada. */
const FLAT = 1e-9;

/** Tramo entre dos puntos. La velocidad cambia siempre en la misma proporción por segundo del original. */
interface Stretch {
  length: number;
  speed: number;
  /** Lo que crece el logaritmo de la velocidad por flick del original. */
  growth: number;
  /** Lo que dura en la timeline. */
  lasts: number;
}

const elapsedIn = (speed: number, growth: number, distance: number) =>
  growth === 0 ? distance / speed : -Math.expm1(-growth * distance) / (growth * speed);

const distanceIn = (speed: number, growth: number, elapsed: number) =>
  growth === 0 ? elapsed * speed : -Math.log1p(-growth * speed * elapsed) / growth;

function stretchBetween(from: SpeedPoint, to: SpeedPoint): Stretch {
  const length = to.at - from.at;
  const change = Math.log(to.speed / from.speed);
  const growth = Math.abs(change) < FLAT ? 0 : change / length;
  return { length, speed: from.speed, growth, lasts: elapsedIn(from.speed, growth, length) };
}

/** Los tramos entre puntos seguidos, y el ritmo que se mantiene antes del primero y después del último. */
function shape(ramp: readonly SpeedPoint[]) {
  const stretches: Stretch[] = [];
  for (const [index, to] of ramp.entries()) {
    const from = ramp[index - 1];
    if (from) stretches.push(stretchBetween(from, to));
  }
  return {
    origin: ramp[0]?.at ?? 0,
    before: ramp[0]?.speed ?? 1,
    stretches,
    after: ramp.at(-1)?.speed ?? 1,
  };
}

/**
 * Instante, contado desde el primer punto de la curva, en el que se llega a un punto del original. Es la
 * integral de 1 / velocidad, que aquí tiene fórmula exacta: no se acumula error por muy largo que sea.
 */
export function rampElapsed(ramp: readonly SpeedPoint[], source: number): number {
  const { origin, before, stretches, after } = shape(ramp);
  let rest = source - origin;
  if (rest <= 0) return rest / before;
  let elapsed = 0;
  for (const { length, speed, growth, lasts } of stretches) {
    if (rest < length) return elapsed + elapsedIn(speed, growth, rest);
    rest -= length;
    elapsed += lasts;
  }
  return elapsed + rest / after;
}

/** La inversa de `rampElapsed`. */
export function rampSource(ramp: readonly SpeedPoint[], elapsed: number): number {
  const { origin, before, stretches, after } = shape(ramp);
  if (elapsed <= 0) return origin + elapsed * before;
  let rest = elapsed;
  let source = origin;
  for (const { length, speed, growth, lasts } of stretches) {
    if (rest < lasts) return source + distanceIn(speed, growth, rest);
    rest -= lasts;
    source += length;
  }
  return source + rest * after;
}

/** Lo que tarda en la timeline en ir de un punto del original a otro. Sin redondear. */
export const elapsedBetween = ({ speed, ramp }: Pace, from: number, to: number) =>
  ramp ? rampElapsed(ramp, to) - rampElapsed(ramp, from) : (to - from) / speed;

/** Lo que avanza por el original en un tiempo de la timeline. Sin redondear. */
export const distanceFrom = ({ speed, ramp }: Pace, from: number, elapsed: number) =>
  ramp ? rampSource(ramp, rampElapsed(ramp, from) + elapsed) - from : elapsed * speed;

type Placed = Pace & Pick<MediaClip, 'start' | 'sourceIn'>;

/** Instante del original que suena o se ve en un instante de la timeline. */
export const sourceTime = (clip: Placed, time: number): number =>
  clip.sourceIn + Math.round(distanceFrom(clip, clip.sourceIn, time - clip.start));

/** La inversa de `sourceTime`: cuándo se llega en la timeline a un instante del original. */
export const timelineTime = (clip: Placed, source: number): number =>
  clip.start + Math.round(elapsedBetween(clip, clip.sourceIn, source));

/** Velocidad en un punto del original. */
export function speedAtSource({ speed, ramp }: Pace, source: number): number {
  if (!ramp) return speed;
  const next = ramp.findIndex(({ at }) => at > source);
  const to = ramp[next];
  const from = next === -1 ? ramp.at(-1) : ramp[next - 1];
  if (!from || !to) return (from ?? to)?.speed ?? 1;
  return from.speed * (to.speed / from.speed) ** ((source - from.at) / (to.at - from.at));
}

/** Velocidad en un instante de la timeline. */
export const speedAt = (clip: Placed, time: number) => speedAtSource(clip, sourceTime(clip, time));

/** Posición de 0 a 1 en lo que se usa del original, y velocidad. */
export interface RampShape {
  x: number;
  speed: number;
}

type Used = Pick<MediaClip, 'sourceIn' | 'sourceOut'>;

/**
 * La curva tal como se ve en el clip, siempre de un borde al otro. Lo que haya quedado fuera al recortar o
 * dividir no aparece.
 */
export function rampShape({ sourceIn, sourceOut, ...clip }: Used & Pace): RampShape[] {
  const length = sourceOut - sourceIn;
  const inside = (clip.ramp ?? []).filter(({ at }) => at > sourceIn && at < sourceOut);
  return [
    { x: 0, speed: speedAtSource(clip, sourceIn) },
    ...inside.map(({ at, speed }) => ({ x: (at - sourceIn) / length, speed })),
    { x: 1, speed: speedAtSource(clip, sourceOut) },
  ];
}

/** Lleva una forma al tramo que usa un clip. */
export const rampFrom = ({ sourceIn, sourceOut }: Used, points: readonly RampShape[]) =>
  points.map(({ x, speed }) => ({ at: Math.round(sourceIn + x * (sourceOut - sourceIn)), speed }));

const points = (...list: [x: number, speed: number][]): RampShape[] =>
  list.map(([x, speed]) => ({ x, speed }));

/** Formas de partida, pensadas para que lo lento caiga donde suele estar la acción. */
export const RAMP_PRESETS = {
  montage: points([0, 1], [0.25, 1], [0.38, 6], [0.5, 0.5], [0.75, 0.5], [1, 1]),
  hero: points([0, 1], [0.28, 5], [0.4, 0.4], [0.6, 0.4], [0.72, 5], [1, 1]),
  bullet: points([0, 5], [0.35, 5], [0.45, 0.3], [0.58, 0.3], [0.68, 5], [1, 5]),
  jump: points([0, 1], [0.4, 1], [0.44, 6], [0.56, 6], [0.6, 1], [1, 1]),
  'fast-in': points([0, 5], [0.35, 5], [0.55, 1], [1, 1]),
  'fast-out': points([0, 1], [0.45, 1], [0.65, 5], [1, 5]),
} as const;
export type RampPreset = keyof typeof RAMP_PRESETS;
