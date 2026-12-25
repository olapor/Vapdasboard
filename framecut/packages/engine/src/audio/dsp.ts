import type { GainPoint } from '@framecut/core';

export interface StereoBlock {
  left: Float32Array;
  right: Float32Array;
}

/** Pasa a estéreo con los coeficientes habituales. Orden de canales: L R C LFE Ls Rs. */
export function toStereo(channels: readonly Float32Array[]): StereoBlock {
  const [first, second, third, fourth, fifth, sixth] = channels;
  if (!first) return { left: new Float32Array(0), right: new Float32Array(0) };
  if (!second) return { left: first, right: first };
  if (channels.length === 4 && third && fourth) {
    return {
      left: first.map((value, i) => (value + (third[i] ?? 0)) / 2),
      right: second.map((value, i) => (value + (fourth[i] ?? 0)) / 2),
    };
  }
  if (channels.length >= 6 && third && fifth && sixth) {
    const mix = (front: Float32Array, rear: Float32Array) =>
      front.map((value, i) => value + Math.SQRT1_2 * ((third[i] ?? 0) + (rear[i] ?? 0)));
    return { left: mix(first, fifth), right: mix(second, sixth) };
  }
  return { left: first, right: second };
}

/** Muestras de más que necesita `resample` antes y después del tramo que lee. */
export const RESAMPLE_MARGIN = 2;

/**
 * Suma en `output`, desde `offset`, `count` muestras leídas de `input` a partir de `position` y
 * avanzando `step` en cada una. Cambia la frecuencia de muestreo y la velocidad a la vez; con la
 * velocidad cambia el tono, como en una cinta.
 */
export function resample(
  input: Float32Array,
  position: number,
  step: number,
  output: Float32Array,
  offset: number,
  count: number,
  gain: (index: number) => number,
): void {
  for (let i = 0; i < count; i++) {
    const at = position + i * step;
    const index = Math.floor(at + 1e-6);
    const t = Math.max(0, at - index);
    const b = input[index] ?? 0;
    let value = b;
    if (t > 1e-6) {
      // Interpolación cúbica de Hermite.
      const a = input[index - 1] ?? 0;
      const c = input[index + 1] ?? 0;
      const d = input[index + 2] ?? 0;
      const c1 = (c - a) / 2;
      const c2 = a - 2.5 * b + 2 * c - d / 2;
      const c3 = (d - a) / 2 + 1.5 * (b - c);
      value = ((c3 * t + c2) * t + c1) * t + b;
    }
    output[offset + i] = (output[offset + i] ?? 0) + value * gain(i);
  }
}

/**
 * Volumen a lo largo del tramo, en línea recta entre puntos. Recuerda por dónde va: con tiempos
 * crecientes no recorre la lista en cada muestra.
 */
export function gainReader(points: readonly GainPoint[]): (time: number) => number {
  let index = 0;
  return (time) => {
    if (time < (points[index]?.time ?? 0)) index = 0;
    let to = points[index + 1];
    while (to && to.time <= time) to = points[++index + 1];
    const from = points[index];
    if (!from) return 1;
    if (!to || time <= from.time) return from.value;
    return from.value + ((time - from.time) / (to.time - from.time)) * (to.value - from.value);
  };
}
