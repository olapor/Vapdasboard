/** Ventana en la que se mide el ritmo: la exportación va más despacio donde hay más capas. */
const WINDOW = 15_000;
/** Antes de esto, el arranque del codificador falsea la medida. */
const WARM_UP = 2_000;

/** Calcula lo que falta con el ritmo real de los últimos segundos. */
export function createRemainingTime() {
  const marks: { frames: number; at: number }[] = [];
  /** Segundos que faltan, o `undefined` si aún no hay datos para saberlo. */
  return (frames: number, total: number, now: number): number | undefined => {
    marks.push({ frames, at: now });
    while (marks[1] && now - marks[1].at >= WINDOW) marks.shift();
    const [first] = marks;
    if (!first || now - first.at < WARM_UP || frames <= first.frames) return undefined;
    const perFrame = (now - first.at) / (frames - first.frames);
    return ((total - frames) * perFrame) / 1000;
  };
}
