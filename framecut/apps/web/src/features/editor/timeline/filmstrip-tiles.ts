export interface Tile {
  /** Posición dentro del clip, en píxeles. */
  x: number;
  /** Instante del archivo, en segundos. */
  seconds: number;
}

interface TileOptions {
  /** Tramo visible del clip, en píxeles desde su principio. */
  from: number;
  to: number;
  tileWidth: number;
  /** Segundos del archivo que pasan por cada píxel. */
  secondsPerPixel: number;
  sourceIn: number;
  /** Con una curva de velocidad, instante del archivo en cada píxel. Sin ella, avanza siempre igual. */
  sourceAt?: (x: number) => number;
}

/**
 * Fotogramas que cubren lo visible. Los instantes caen en una rejilla que solo cambia al doblar la
 * escala: así, desplazarse o ampliar un poco aprovecha los que ya estaban leídos.
 */
export function filmstripTiles({
  from,
  to,
  tileWidth,
  secondsPerPixel,
  sourceIn,
  sourceAt = (x) => sourceIn + x * secondsPerPixel,
}: TileOptions): Tile[] {
  const step = 2 ** Math.floor(Math.log2(tileWidth * secondsPerPixel));
  const tiles: Tile[] = [];
  for (let index = Math.floor(from / tileWidth); index * tileWidth < to; index++) {
    const x = index * tileWidth;
    const seconds = Math.floor(sourceAt(x) / step + 1e-6) * step;
    tiles.push({ x, seconds });
  }
  return tiles;
}
