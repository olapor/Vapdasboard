import { describe, expect, it } from 'vitest';
import { boxBounds, boxContains, layerBox, pointInBox } from './layer-box';
import type { Placement } from './layer-box';
import { move, pinch, scale, spin } from './placement';
import type { PlacementContext } from './placement';

const frame = { width: 1920, height: 1080 };
const size = { width: 400, height: 200 };
const still: Placement = { x: 0, y: 0, scale: 1, rotation: 0 };
const context = (tolerance = 0): PlacementContext => ({
  frame,
  tolerance,
  boxOf: (placement) => layerBox(size, placement, frame),
});

describe('caja de una capa', () => {
  it('coloca la caja donde dibuja el compositor', () => {
    const box = layerBox(size, { x: 0.25, y: -0.5, scale: 2, rotation: 90 }, frame);
    expect(box).toEqual({ center: { x: 1440, y: 0 }, width: 800, height: 400, rotation: 90 });
    const bounds = boxBounds(box);
    expect(bounds.left).toBeCloseTo(1240);
    expect(bounds.bottom).toBeCloseTo(400);
    // La esquina superior izquierda, girada 90° a la derecha, queda arriba a la derecha.
    const corner = pointInBox(box, -0.5, -0.5);
    expect(corner.x).toBeCloseTo(1640);
    expect(corner.y).toBeCloseTo(-400);
  });

  it('distingue lo que está dentro cuando está girada', () => {
    const box = layerBox(size, { ...still, rotation: 45 }, frame);
    expect(boxContains(box, { x: 960 + 130, y: 540 + 130 })).toBe(true);
    // Dentro del rectángulo que la envuelve, pero fuera de la caja.
    expect(boxContains(box, { x: 960 + 130, y: 540 - 130 })).toBe(false);
    expect(boxContains(box, { x: 960 + 130, y: 540 - 130 }, 100)).toBe(true);
  });
});

describe('mover', () => {
  it('sigue al puntero sin imán', () => {
    const { placement, guides } = move(still, { x: 192, y: -108 }, context());
    expect(placement).toEqual({ x: 0.1, y: -0.1, scale: 1, rotation: 0 });
    expect(guides).toEqual([]);
  });

  it('se pega al centro y a los bordes, y enseña dónde', () => {
    expect(move(still, { x: 6, y: -7 }, context(10))).toEqual({
      placement: still,
      guides: [
        { axis: 'x', at: 960 },
        { axis: 'y', at: 540 },
      ],
    });
    const corner = move(still, { x: 755, y: 445 }, context(10));
    expect(corner.placement.x * 1920).toBeCloseTo(760, 1);
    expect(corner.placement.y * 1080).toBeCloseTo(440, 1);
    expect(corner.guides).toEqual([
      { axis: 'x', at: 1920 },
      { axis: 'y', at: 1080 },
    ]);
  });

  it('usa el contorno real de una capa girada', () => {
    const turned = { ...still, rotation: 90 };
    const { placement } = move(turned, { x: -855, y: 0 }, context(10));
    expect(placement.x * 1920).toBeCloseTo(-860, 1);
  });

  it('no sale de lo que admite el documento', () => {
    expect(move(still, { x: 1e6, y: -1e6 }, context()).placement).toMatchObject({ x: 5, y: -5 });
  });
});

describe('escalar', () => {
  const corner = { x: 960 + 200, y: 540 + 100 };

  it('mantiene el centro y lleva la esquina al puntero', () => {
    const { placement } = scale(still, corner, { x: 960 + 400, y: 540 + 200 }, context());
    expect(placement).toEqual({ ...still, scale: 2 });
  });

  it('se ajusta al ancho del fotograma', () => {
    const { placement, guides } = scale(
      still,
      corner,
      { x: 960 + 955, y: 540 + 477.5 },
      context(8),
    );
    expect(placement.scale).toBeCloseTo(4.8);
    expect(guides.map(({ at }) => at)).toEqual([0, 960, 1920, 540]);
  });

  it('nunca llega a cero ni se dispara', () => {
    expect(scale(still, corner, { x: 960, y: 540 }, context(8)).placement.scale).toBe(0.01);
    expect(scale(still, { x: 960, y: 540 }, { x: 9999, y: 540 }, context()).placement.scale).toBe(
      10,
    );
  });
});

describe('girar', () => {
  const top = { x: 960, y: 340 };

  it('sigue al puntero alrededor del centro', () => {
    expect(spin(still, top, { x: 1160, y: 540 }, context()).placement.rotation).toBe(90);
    expect(spin(still, top, { x: 760, y: 540 }, context()).placement.rotation).toBe(-90);
  });

  it('se pega a los múltiplos de 45° solo con imán', () => {
    const almost = { x: 960 + 200, y: 540 - 196 };
    expect(spin(still, top, almost, context(8)).placement.rotation).toBe(45);
    expect(spin(still, top, almost, context()).placement.rotation).toBeCloseTo(45.58);
  });

  it('cruza el medio giro por el camino corto', () => {
    const start = { ...still, rotation: 170 };
    const from = { x: 960 - 10, y: 540 + 200 };
    const to = { x: 960 + 10, y: 540 + 200 };
    expect(spin(start, from, to, context()).placement.rotation).toBeCloseTo(170 - 5.72);
  });
});

describe('pellizcar', () => {
  it('escala alrededor de los dedos, no del centro', () => {
    const from = [
      { x: 860, y: 540 },
      { x: 960, y: 540 },
    ] as const;
    const to = [
      { x: 860, y: 540 },
      { x: 1060, y: 540 },
    ] as const;
    const { placement } = pinch(still, from, to, context());
    expect(placement.scale).toBe(2);
    // El dedo que no se mueve sigue sobre el mismo punto: 100 px a la izquierda pasan a ser 200.
    expect(placement.x * 1920).toBeCloseTo(100, 1);
  });

  it('gira y mueve a la vez', () => {
    const from = [
      { x: 860, y: 540 },
      { x: 1060, y: 540 },
    ] as const;
    const to = [
      { x: 1160, y: 440 },
      { x: 1160, y: 640 },
    ] as const;
    const { placement } = pinch(still, from, to, context());
    expect(placement).toMatchObject({ scale: 1, rotation: 90, y: 0 });
    expect(placement.x * 1920).toBeCloseTo(200, 1);
  });
});
