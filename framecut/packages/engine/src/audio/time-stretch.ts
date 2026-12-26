import type { AudioReader } from './audio-reader';
import type { StereoBlock } from './dsp';

/** Cada grano dura el doble de su avance: así cubre varios ciclos de una voz grave. */
const HOP_SECONDS = 0.02;
/** Hasta dónde se desplaza un grano para que su onda encaje con la anterior. */
const SEARCH_SECONDS = 0.01;
/** Granos que se calculan de más al empezar en mitad de un clip, para que ya estén encajados. */
const WARM_UP = 4;
const COARSE_STEP = 6;

/**
 * Cambia la velocidad sin cambiar el tono (WSOLA): repite u omite trozos cortos del original,
 * eligiendo los que continúan la onda. Se lee como el original, pero ya estirado: la muestra `n`
 * suena en el instante `n / sampleRate` del resultado.
 *
 * La rejilla de granos parte del principio del archivo, no del clip: dividir un clip no la mueve.
 *
 * `sourceAt` dice en qué segundo del original se está en cada segundo del resultado. Con una velocidad que
 * cambia, cada grano sale de su sitio y el tono sigue sin cambiar.
 */
export function createTimeStretch(
  reader: AudioReader,
  sourceAt: (seconds: number) => number,
): AudioReader {
  const hop = Math.round(HOP_SECONDS * reader.sampleRate);
  const search = Math.round(SEARCH_SECONDS * reader.sampleRate);
  const window = Float32Array.from(
    { length: hop },
    (_, i) => 0.5 - 0.5 * Math.cos((Math.PI * (i + 0.5)) / hop),
  );
  const source = createWindowedReader(reader);
  /** Principio en el original de los granos ya encajados. */
  const placed = new Map<number, number>();

  const ideal = (grain: number) =>
    Math.round(sourceAt((grain * hop) / reader.sampleRate) * reader.sampleRate);

  const place = (grain: number, input: StereoBlock, base: number): number => {
    const target = ideal(grain);
    const previous = placed.get(grain - 1);
    if (previous === undefined) return target;
    const natural = previous + hop;
    return target + bestOffset(input, natural - base, target - base, hop, search);
  };

  return {
    sampleRate: reader.sampleRate,
    async read(from, to) {
      const firstGrain = Math.floor(from / hop) - 1;
      const lastGrain = Math.floor((to - 1) / hop);
      let start = firstGrain;
      if (!placed.has(firstGrain)) {
        placed.clear();
        start -= WARM_UP;
      }
      const base = ideal(start) - search;
      const input = await source.read(base, ideal(lastGrain) + search + 2 * hop);

      const output = { left: new Float32Array(to - from), right: new Float32Array(to - from) };
      for (let grain = start; grain <= lastGrain; grain++) {
        let position = placed.get(grain);
        if (position === undefined) {
          position = place(grain, input, base);
          placed.set(grain, position);
        }
        if (grain < firstGrain) continue;
        const offset = position - base;
        const first = Math.max(from, grain * hop);
        const last = Math.min(to, (grain + 2) * hop);
        for (let n = first; n < last; n++) {
          const i = n - grain * hop;
          const weight = i < hop ? (window[i] ?? 0) : 1 - (window[i - hop] ?? 0);
          const at = n - from;
          output.left[at] = (output.left[at] ?? 0) + weight * (input.left[offset + i] ?? 0);
          output.right[at] = (output.right[at] ?? 0) + weight * (input.right[offset + i] ?? 0);
        }
      }
      for (const grain of placed.keys()) if (grain < lastGrain - 2) placed.delete(grain);
      return output;
    },
    close: reader.close,
  };
}

/** Desplazamiento con el que el tramo en `target` se parece más al que empieza en `reference`. */
function bestOffset(
  { left, right }: StereoBlock,
  reference: number,
  target: number,
  length: number,
  search: number,
): number {
  const score = (offset: number, stride: number) => {
    let product = 0;
    let energy = 1e-9;
    for (let i = 0; i < length; i += stride) {
      const a = (left[reference + i] ?? 0) + (right[reference + i] ?? 0);
      const b = (left[target + offset + i] ?? 0) + (right[target + offset + i] ?? 0);
      product += a * b;
      energy += b * b;
    }
    return product / Math.sqrt(energy);
  };
  const best = (from: number, to: number, step: number, stride: number, initial: number) => {
    let winner = initial;
    let highest = score(initial, stride);
    for (let offset = from; offset <= to; offset += step) {
      const value = score(offset, stride);
      // Con silencio todos empatan: se queda en su sitio.
      if (value > highest + 1e-6) {
        highest = value;
        winner = offset;
      }
    }
    return winner;
  };
  const coarse = best(-search, search, COARSE_STEP, 4, 0);
  return best(
    Math.max(-search, coarse - COARSE_STEP),
    Math.min(search, coarse + COARSE_STEP),
    1,
    2,
    coarse,
  );
}

/** Los granos vuelven un poco atrás; el lector solo sabe avanzar. Conserva lo último leído. */
function createWindowedReader(reader: AudioReader) {
  let start = 0;
  let block: StereoBlock = { left: new Float32Array(0), right: new Float32Array(0) };
  return {
    async read(from: number, to: number): Promise<StereoBlock> {
      const end = start + block.left.length;
      const kept = from >= start && from < end ? end - from : 0;
      const target = Math.max(to, from + kept);
      const fresh = from + kept < target ? await reader.read(from + kept, target) : undefined;
      const join = (channel: 'left' | 'right') => {
        const joined = new Float32Array(target - from);
        if (kept > 0) joined.set(block[channel].subarray(from - start));
        if (fresh) joined.set(fresh[channel], kept);
        return joined;
      };
      block = { left: join('left'), right: join('right') };
      start = from;
      return block;
    },
  };
}
