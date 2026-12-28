import { FLICKS_PER_SECOND } from '@framecut/core';
import { describe, expect, it } from 'vitest';
import type { FaceSample, Seen } from './faces/camera';
import { planLayout } from './layout';

const S = FLICKS_PER_SECOND;
const face = (x: number, talk = 0) => ({ x, y: 0.4, width: 0.1, height: 0.18, talk });
const seen = (faces: (index: number) => FaceSample['faces'], cut?: number): Seen => ({
  samples: Array.from({ length: 40 }, (_, index) => ({
    ...{ at: index / 4, cut: index === 0 || index === cut, faces: faces(index) },
  })),
});
const plan = (fit: Parameters<typeof planLayout>[1]['fit'], what: Seen | undefined, sourceIn = 0) =>
  planLayout([{ index: 0, start: 0, duration: 10 * S - sourceIn, sourceIn }], {
    ...{ fit, source: { width: 1920, height: 1080 }, frame: { width: 1080, height: 1920 } },
    ...{ rate: { num: 30, den: 1 }, seen: what },
  });

/** Lo que sobresale la imagen por cada lado: si el centro se va más allá, se vería el fondo. */
const reach = (scale: number) => ((1920 / 1080 / (1080 / 1920)) * scale - 1) / 2;

describe('planLayout', () => {
  it('centra si no hay caras o no se piden', () => {
    for (const layout of [
      plan(
        'cover',
        seen(() => [face(0.9)]),
      ),
      plan('follow', undefined),
    ]) {
      expect(layout.pieces).toMatchObject([{ main: { transform: {}, keyframes: {} } }]);
    }
  });

  it('lleva la cara al centro sin enseñar el borde', () => {
    const [middle] = plan(
      'follow',
      seen(() => [face(0.7)]),
    ).pieces;
    const { x = 0, scale = 1 } = middle?.main.transform ?? {};
    // La cara está al 70 % del ancho: su sitio en el cuadro, tras desplazarla, es el centro.
    expect(x + (0.7 - 0.5) * (1920 / 1080 / (1080 / 1920)) * scale).toBeCloseTo(0);
    const [edge] = plan(
      'follow',
      seen(() => [face(0.99)]),
    ).pieces;
    expect(edge?.main.transform.x).toBeCloseTo(-reach(edge?.main.transform.scale ?? 1));
  });

  it('salta de una persona a otra en un solo fotograma', () => {
    const talking = seen((index) => [face(0.2, index < 20 ? 9 : 1), face(0.8, index < 20 ? 1 : 9)]);
    const x = plan('follow', talking).pieces[0]?.main.keyframes.x ?? [];
    expect(x).toHaveLength(2);
    expect((x[1]?.time ?? 0) - (x[0]?.time ?? 0)).toBe(S / 30);
  });

  it('los tiempos cuentan desde el principio del trozo', () => {
    const talking = seen((index) => [face(0.2, index < 20 ? 9 : 1), face(0.8, index < 20 ? 1 : 9)]);
    const at = (sourceIn: number) =>
      plan('follow', talking, sourceIn).pieces[0]?.main.keyframes.x?.[1]?.time ?? 0;
    expect(at(0) - at(2 * S)).toBe(2 * S);
  });

  it('parte el trozo donde cambia el plano, sin huecos', () => {
    const { pieces } = plan(
      'follow',
      seen((index) => [face(index < 20 ? 0.2 : 0.8)], 20),
    );
    expect(pieces.map(({ start, duration, sourceIn }) => [start, duration, sourceIn])).toEqual([
      [0, 5 * S, 0],
      [5 * S, 5 * S, 5 * S],
    ]);
  });

  it('reparte el cuadro entre dos personas', () => {
    const { pieces, seam } = plan(
      'duo',
      seen(() => [face(0.25, 3), face(0.75, 1)]),
    );
    expect(seam).toBe(0.5);
    expect(pieces[0]?.second?.transform.y).toBe(-0.25);
    expect(pieces[0]?.main.transform.y).toBe(0.25);
    // Nadie sale en el recorte del otro.
    expect(1 - (pieces[0]?.second?.framing.crop.right ?? 0)).toBeLessThan(0.7);
    expect(pieces[0]?.main.framing.crop.left).toBeGreaterThan(0.3);
  });

  it('pone la cámara arriba sin salirse de su recuadro', () => {
    const box = { left: 0.02, top: 0.7, right: 0.25, bottom: 0.98 };
    const { pieces, seam } = plan('facecam', {
      ...seen(() => [{ ...face(0.12), y: 0.82 }]),
      facecam: { spot: { x: 0.12, y: 0.82, width: 0.06 }, box },
    });
    const crop = pieces[0]?.second?.framing.crop;
    expect(seam).toBe(0.36);
    expect(crop?.left).toBeGreaterThanOrEqual(box.left - 1e-9);
    expect(crop?.top).toBeGreaterThanOrEqual(box.top - 1e-9);
    expect(1 - (crop?.right ?? 0)).toBeLessThanOrEqual(box.right + 1e-9);
    expect(1 - (crop?.bottom ?? 0)).toBeLessThanOrEqual(box.bottom + 1e-9);
  });
});
