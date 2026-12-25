/** Por debajo de este parecido, lo encontrado es ruido y no la señal. */
const MIN_SIMILARITY = 0.6;

/**
 * Muestras que se ha retrasado `signal` dentro de `recorded` respecto a `expected`, buscando hasta
 * `range` a cada lado. `undefined` si no aparece.
 */
export function findLag(
  signal: Float32Array,
  recorded: Float32Array,
  expected: number,
  range: number,
): number | undefined {
  const energy = signal.reduce((sum, value) => sum + value * value, 0);
  let best = { lag: 0, similarity: 0 };
  for (let lag = -range; lag <= range; lag++) {
    let product = 0;
    let recordedEnergy = 0;
    for (let i = 0; i < signal.length; i++) {
      const value = recorded[expected + lag + i] ?? 0;
      product += (signal[i] ?? 0) * value;
      recordedEnergy += value * value;
    }
    const similarity = product / Math.sqrt(energy * recordedEnergy || Infinity);
    if (similarity > best.similarity) best = { lag, similarity };
  }
  return best.similarity >= MIN_SIMILARITY ? best.lag : undefined;
}
