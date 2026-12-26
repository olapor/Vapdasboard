import type { StereoBlock } from './dsp';

/** La que esperan los modelos de voz. */
export const SPEECH_RATE = 16000;
const FACTOR = 3;
/** Frecuencia a la que hay que mezclar para `toSpeech`. */
export const SPEECH_MIX_RATE = SPEECH_RATE * FACTOR;
/** Muestras de más, a cada lado, que necesita `toSpeech`. */
export const SPEECH_MARGIN = 48;

/**
 * Paso bajo a 7 kHz. Sin él, lo agudo se doblaría sobre la voz al bajar la frecuencia. Seno cardinal con
 * ventana de Blackman, de suma 1.
 */
const LOW_PASS = (() => {
  const cut = 7000 / SPEECH_MIX_RATE;
  const taps = Array.from({ length: SPEECH_MARGIN * 2 + 1 }, (_, index) => {
    const x = index - SPEECH_MARGIN;
    const phase = (Math.PI * index) / SPEECH_MARGIN;
    const blackman = 0.42 - 0.5 * Math.cos(phase) + 0.08 * Math.cos(2 * phase);
    return (x === 0 ? 2 * cut : Math.sin(2 * Math.PI * cut * x) / (Math.PI * x)) * blackman;
  });
  const sum = taps.reduce((total, tap) => total + tap, 0);
  return Float32Array.from(taps, (tap) => tap / sum);
})();

/** Pasa a un canal de 16 kHz una mezcla de 48 kHz con `SPEECH_MARGIN` muestras de más a cada lado. */
export function toSpeech({ left, right }: StereoBlock): Float32Array {
  const output = new Float32Array(
    Math.max(0, Math.ceil((left.length - 2 * SPEECH_MARGIN) / FACTOR)),
  );
  for (let i = 0; i < output.length; i++) {
    let sum = 0;
    for (let tap = 0; tap < LOW_PASS.length; tap++) {
      const at = i * FACTOR + tap;
      sum += (LOW_PASS[tap] ?? 0) * ((left[at] ?? 0) + (right[at] ?? 0));
    }
    output[i] = sum / 2;
  }
  return output;
}

/** Tramos de 50 ms. Por debajo de este volumen (unos −50 dB) no se entiende nada. */
const BLOCK = SPEECH_RATE / 20;
const AUDIBLE = 0.003;
/** Silencio que separa dos tramos. Una pausa al hablar es más corta. */
const PAUSE = 1.5 * SPEECH_RATE;
const PADDING = 0.2 * SPEECH_RATE;

/**
 * Primer tramo con sonido. Con silencios largos, el modelo se inventa frases y pierde la cuenta del tiempo.
 * `ended` indica que detrás hay una pausa, y no el final de lo que se le ha dado.
 */
export function audibleStretch(
  samples: Float32Array,
): { from: number; to: number; ended: boolean } | undefined {
  let from: number | undefined;
  let heard = 0;
  for (let at = 0; at < samples.length; at += BLOCK) {
    const block = samples.subarray(at, at + BLOCK);
    const power = block.reduce((sum, value) => sum + value * value, 0) / block.length;
    if (power >= AUDIBLE ** 2) {
      from ??= Math.max(0, at - PADDING);
      heard = at + block.length;
    } else if (from !== undefined && at + BLOCK - heard >= PAUSE) {
      return { from, to: heard + PADDING, ended: true };
    }
  }
  return from === undefined ? undefined : { from, to: samples.length, ended: false };
}
