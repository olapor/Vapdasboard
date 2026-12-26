/** Resolución de la forma de onda guardada. Suficiente para distinguir un fotograma a 60 fps. */
export const PEAKS_PER_SECOND = 100;

/** Acumula el pico de amplitud de cada tramo de 1/100 s a partir de audio en bloques. */
export class PeakAccumulator {
  private peaks: Uint8Array;

  constructor(durationSeconds: number) {
    this.peaks = new Uint8Array(Math.max(1, Math.ceil(durationSeconds * PEAKS_PER_SECOND)));
  }

  add(samples: Float32Array, timestamp: number, sampleRate: number): void {
    for (let i = 0; i < samples.length; i++) {
      const index = Math.floor((timestamp + i / sampleRate) * PEAKS_PER_SECOND);
      if (index < 0 || index >= this.peaks.length) continue;
      const level = Math.min(255, Math.round(Math.abs(samples[i] ?? 0) * 255));
      if (level > (this.peaks[index] ?? 0)) this.peaks[index] = level;
    }
  }

  finish(): Uint8Array {
    return this.peaks;
  }
}
