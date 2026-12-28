import { describe, expect, it } from 'vitest';
import { findFacecam, planShots } from './camera';
import type { FaceSample, SeenFace } from './camera';

const face = (x: number, talk = 0, width = 0.12): SeenFace => ({
  ...{ x, y: 0.35, width, height: width * 1.6, talk },
});
const samples = (count: number, faces: (index: number) => SeenFace[]): FaceSample[] =>
  Array.from({ length: count }, (_, index) => ({
    ...{ at: index / 4, cut: index === 0, faces: faces(index) },
  }));
const VIEW = 0.316;

describe('planShots', () => {
  it('no mueve la cámara por un balanceo pequeño', () => {
    const [shot] = planShots(
      samples(40, (index) => [face(0.7 + (index % 2) * 0.02)]),
      VIEW,
    );
    expect(shot?.path).toHaveLength(1);
    expect(shot?.path[0]?.x).toBeCloseTo(0.71, 1);
  });

  it('acompaña a quien cruza la imagen', () => {
    const [shot] = planShots(
      samples(40, (index) => [face(0.2 + index * 0.015)]),
      VIEW,
    );
    expect(shot?.path.length).toBeGreaterThan(5);
    expect(shot?.path.slice(1).every(({ jump }) => !jump)).toBe(true);
    expect(shot?.path.at(-1)?.x).toBeGreaterThan(0.7);
  });

  it('pasa de una persona a otra cuando cambia quien habla', () => {
    const [shot] = planShots(
      samples(60, (index) => [face(0.2, index < 30 ? 9 : 1), face(0.8, index < 30 ? 1 : 9)]),
      VIEW,
    );
    expect(shot?.path.map(({ x }) => x)).toEqual([0.2, 0.8]);
    expect(shot?.path[1]).toMatchObject({ jump: true });
    expect(Math.abs((shot?.path[1]?.at ?? 0) - 7.5)).toBeLessThan(1.5);
    expect(shot?.pair?.map(({ x }) => x)).toEqual([0.2, 0.8]);
  });

  it('un gesto suelto de quien escucha no le da el plano', () => {
    const [shot] = planShots(
      samples(60, (index) => [face(0.2, 6), face(0.8, index === 30 ? 20 : 1)]),
      VIEW,
    );
    expect(shot?.path).toHaveLength(1);
  });

  it('encuadra juntos a dos que caben', () => {
    const [shot] = planShots(
      samples(20, () => [face(0.45, 1, 0.06), face(0.55, 5, 0.06)]),
      VIEW,
    );
    expect(shot?.path).toHaveLength(1);
    expect(shot?.path[0]?.x).toBeCloseTo(0.5);
  });

  it('separa los planos en el fotograma exacto del corte', () => {
    const list = samples(20, (index) => [face(index < 10 ? 0.2 : 0.8)]);
    Object.assign(list[10] ?? {}, { cut: true, since: 2.4 });
    const shots = planShots(list, VIEW);
    expect(shots.map(({ from, to }) => [from, to])).toEqual([
      [0, 2.4],
      [2.4, Infinity],
    ]);
  });

  it('sin nadie, no inventa', () => {
    expect(
      planShots(
        samples(8, () => []),
        VIEW,
      ),
    ).toMatchObject([{ face: 0, pair: undefined }]);
  });
});

describe('findFacecam', () => {
  it('encuentra la cara pequeña y quieta de una esquina', () => {
    const found = findFacecam(
      samples(40, (index) => [
        { ...face(0.12, 0, 0.05), y: 0.85 },
        { ...face((index * 0.37) % 1, 0, 0.08), y: 0.5 },
      ]),
    );
    expect(found).toMatchObject({ x: 0.12, y: 0.85 });
  });

  it('una entrevista no lo es', () => {
    expect(findFacecam(samples(40, () => [face(0.5, 0, 0.25)]))).toBeUndefined();
    expect(findFacecam([])).toBeUndefined();
  });
});
