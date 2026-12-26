import { describe, expect, it } from 'vitest';
import { filmstripTiles } from './filmstrip-tiles';

const options = { from: 0, to: 300, tileWidth: 100, secondsPerPixel: 0.02, sourceIn: 0 };

describe('filmstripTiles', () => {
  it('cubre lo visible con instantes crecientes', () => {
    expect(filmstripTiles(options)).toEqual([
      { x: 0, seconds: 0 },
      { x: 100, seconds: 2 },
      { x: 200, seconds: 4 },
    ]);
    expect(filmstripTiles({ ...options, from: 150, to: 210 }).map(({ x }) => x)).toEqual([
      100, 200,
    ]);
  });

  it('empieza donde empieza el recorte', () => {
    expect(filmstripTiles({ ...options, sourceIn: 5 })[0]).toEqual({ x: 0, seconds: 4 });
  });

  it('con una curva de velocidad cada fotograma sale de su instante', () => {
    const tiles = filmstripTiles({ ...options, sourceAt: (x) => (x / 100) ** 2 * 3 });
    expect(tiles.map(({ seconds }) => seconds)).toEqual([0, 2, 12]);
  });

  it('una escala parecida pide los mismos instantes', () => {
    const seconds = (secondsPerPixel: number) =>
      new Set(filmstripTiles({ ...options, secondsPerPixel }).map((tile) => tile.seconds % 1));
    expect(seconds(0.012)).toEqual(new Set([0]));
    expect(seconds(0.018)).toEqual(new Set([0]));
  });
});
