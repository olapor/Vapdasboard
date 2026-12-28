import { describe, expect, it } from 'vitest';
import { createEdgeMap } from './frame-edges';

const [WIDTH, HEIGHT] = [160, 90];
const spot = { x: 0.15, y: 0.8, width: 0.06 };

/** Un juego que se mueve y, si se pide, una cámara fija entre esas columnas y filas. */
const frame = (index: number, camera: boolean) =>
  Float32Array.from({ length: WIDTH * HEIGHT }, (_, at) => {
    const [x, y] = [at % WIDTH, Math.floor(at / WIDTH)];
    if (camera && x >= 8 && x < 44 && y >= 60 && y < 84) return 200;
    return 90 + 60 * Math.sin((x + index * 7) / 9) * Math.cos((y - index * 5) / 7);
  });

describe('createEdgeMap', () => {
  it('encuentra el recuadro de la cámara', () => {
    const edges = createEdgeMap(WIDTH, HEIGHT);
    for (let index = 0; index < 12; index++) edges.add(frame(index, true));
    const box = edges.boxAround(spot);
    expect((box?.left ?? 0) * WIDTH).toBeCloseTo(9.5, 0);
    expect((box?.right ?? 0) * WIDTH).toBeCloseTo(42.5, 0);
    expect((box?.top ?? 0) * HEIGHT).toBeCloseTo(61.5, 0);
    expect((box?.bottom ?? 0) * HEIGHT).toBeCloseTo(82.5, 0);
  });

  it('sin marco no se inventa uno', () => {
    const edges = createEdgeMap(WIDTH, HEIGHT);
    for (let index = 0; index < 12; index++) edges.add(frame(index, false));
    expect(edges.boxAround(spot)).toBeUndefined();
  });
});
