/** Colores en 15 bits: cinco por canal. Basta para agrupar parecidos sin recorrer 16 millones. */
const BINS = 32768;
const bin = (r: number, g: number, b: number) => ((r >> 3) << 10) | ((g >> 3) << 5) | (b >> 3);

export interface Palette {
  /** Tres bytes por color. */
  colors: Uint8Array;
  size: number;
  /** Índice del color más parecido. */
  nearest: (r: number, g: number, b: number) => number;
}

/** Grupo de colores: un tramo de la lista de casillas ocupadas. */
interface Box {
  from: number;
  to: number;
  /** Canal en el que más se diferencian, y cuánto. */
  axis: 0 | 1 | 2;
  spread: number;
}

/** Cuenta colores y los reparte en una paleta: parte siempre el grupo que más error deja. */
export function createPaletteBuilder() {
  const counts = new Uint32Array(BINS);
  const sums = [new Float64Array(BINS), new Float64Array(BINS), new Float64Array(BINS)] as const;
  const used = new Uint16Array(BINS);
  let occupied = 0;

  const mean = (cell: number, axis: 0 | 1 | 2) => (sums[axis][cell] ?? 0) / (counts[cell] ?? 1);

  const measure = (from: number, to: number): Box => {
    let axis: 0 | 1 | 2 = 0;
    let spread = -1;
    for (const channel of [0, 1, 2] as const) {
      let weight = 0;
      let total = 0;
      let squares = 0;
      for (let i = from; i < to; i++) {
        const cell = used[i] ?? 0;
        const count = counts[cell] ?? 0;
        const value = mean(cell, channel);
        weight += count;
        total += count * value;
        squares += count * value * value;
      }
      const error = squares - (total * total) / weight;
      if (error > spread) [axis, spread] = [channel, error];
    }
    return { from, to, axis, spread: to - from > 1 ? spread : 0 };
  };

  const split = ({ from, to, axis }: Box): [Box, Box] => {
    const cells = used.subarray(from, to);
    cells.set(Array.from(cells).sort((a, b) => mean(a, axis) - mean(b, axis)));
    let total = 0;
    for (const cell of cells) total += counts[cell] ?? 0;
    let seen = 0;
    let cut = 1;
    for (; cut < cells.length - 1; cut++) {
      seen += counts[cells[cut - 1] ?? 0] ?? 0;
      if (seen + (counts[cells[cut] ?? 0] ?? 0) / 2 >= total / 2) break;
    }
    return [measure(from, from + cut), measure(from + cut, to)];
  };

  return {
    add(r: number, g: number, b: number) {
      const cell = bin(r, g, b);
      if (counts[cell] === 0) used[occupied++] = cell;
      counts[cell] = (counts[cell] ?? 0) + 1;
      sums[0][cell] = (sums[0][cell] ?? 0) + r;
      sums[1][cell] = (sums[1][cell] ?? 0) + g;
      sums[2][cell] = (sums[2][cell] ?? 0) + b;
    },

    /** Entrega la paleta y olvida lo contado. */
    build(maximum: number): Palette {
      const boxes = occupied > 0 ? [measure(0, occupied)] : [];
      while (boxes.length < maximum) {
        let worst = -1;
        let error = 0;
        boxes.forEach(({ spread }, index) => {
          if (spread > error) [worst, error] = [index, spread];
        });
        const box = boxes[worst];
        if (!box) break;
        boxes.splice(worst, 1, ...split(box));
      }
      const colors = new Uint8Array(boxes.length * 3);
      boxes.forEach(({ from, to }, index) => {
        let count = 0;
        const total = [0, 0, 0];
        for (const cell of used.subarray(from, to)) {
          count += counts[cell] ?? 0;
          sums.forEach((sum, axis) => (total[axis] = (total[axis] ?? 0) + (sum[cell] ?? 0)));
        }
        total.forEach((sum, axis) => (colors[index * 3 + axis] = Math.round(sum / count)));
      });
      for (const cell of used.subarray(0, occupied)) {
        counts[cell] = 0;
        for (const sum of sums) sum[cell] = 0;
      }
      occupied = 0;
      return { colors, size: boxes.length, nearest: createLookup(colors) };
    },
  };
}

/** Recuerda la respuesta de cada casilla: la mayoría de píxeles repite color. */
function createLookup(colors: Uint8Array): Palette['nearest'] {
  const known = new Int16Array(BINS).fill(-1);
  return (r, g, b) => {
    const cell = bin(r, g, b);
    const cached = known[cell] ?? -1;
    if (cached >= 0) return cached;
    // El centro de la casilla, para que la respuesta no dependa de quién preguntó primero.
    const [red, green, blue] = [(r & 248) + 4, (g & 248) + 4, (b & 248) + 4];
    let best = 0;
    let closest = Infinity;
    for (let index = 0; index * 3 < colors.length; index++) {
      const dr = (colors[index * 3] ?? 0) - red;
      const dg = (colors[index * 3 + 1] ?? 0) - green;
      const db = (colors[index * 3 + 2] ?? 0) - blue;
      // El ojo distingue mejor los verdes y peor los azules.
      const distance = 3 * dr * dr + 6 * dg * dg + db * db;
      if (distance < closest) [best, closest] = [index, distance];
    }
    known[cell] = best;
    return best;
  };
}
