import { describe, expect, it } from 'vitest';
import type { Command, EditState } from '../commands/history';
import { undo } from '../commands/history';
import { evaluate } from '../frame/evaluate';
import { clipOf, FRAME, media, projectWith, run, S, text } from '../test-project';
import type { AnimatableProperty, Keyframe } from './clip';
import { interpolate, keyframeTimes, valueAt } from './keyframes';

const set = (
  clipId: string,
  time: number,
  values: Partial<Record<AnimatableProperty, number>>,
): Command => ({
  type: 'clips.setProperties',
  payload: { clipId, time: Math.round(time * S), values },
});
const key = (
  type: 'keyframes.add' | 'keyframes.remove',
  property: AnimatableProperty,
  time: number,
  clipId = 'a',
): Command => ({ type, payload: { clipId, property, time: Math.round(time * S) } });

/** Clip de 1 a 5 s con la opacidad subiendo de 0 (en 1 s) a 1 (en 3 s), con curva suave. */
const animated = () =>
  run(
    projectWith({ V1: [media('a', 1, 4)], T1: [text('t', 0, 4)] }),
    set('a', 1, { opacity: 0 }),
    key('keyframes.add', 'opacity', 1),
    set('a', 3, { opacity: 1 }),
    {
      type: 'keyframes.setCurve',
      payload: { clipId: 'a', property: 'opacity', time: S, curve: 'smooth' },
    },
  );

/** Opacidad de lo que se ve en cada fotograma, sea cual sea el clip. */
const opacities = (state: EditState) =>
  Array.from({ length: 6 * 25 }, (_, frame) => {
    const [layer] = evaluate(state.document, frame * FRAME).layers;
    return layer?.kind === 'clip' ? layer.transform.opacity : null;
  });

describe('interpolar', () => {
  const list: Keyframe[] = [
    { time: 0, value: 0, curve: 'linear' },
    { time: 100, value: 10, curve: 'smooth' },
    { time: 200, value: 20, curve: 'linear' },
  ];

  it.each([
    [-50, 0],
    [0, 0],
    [25, 2.5],
    [100, 10],
    [125, 10 + 10 * (3 / 16 - 2 / 64)],
    [150, 15],
    [200, 20],
    [900, 20],
  ])('en %i vale %f', (time, value) => {
    expect(interpolate(list, time)).toBeCloseTo(value, 10);
  });

  it('sin keyframes usa el valor del clip', () => {
    const clip = media('a', 0, 1);
    expect(interpolate([], 5)).toBeUndefined();
    expect(valueAt(clip, 'scale', 0)).toBe(1);
    expect(valueAt(clip, 'volume', 0)).toBe(1);
  });
});

describe('editar una propiedad', () => {
  it('sin animar cambia el valor; animada, crea o cambia el keyframe del cabezal', () => {
    const plain = run(projectWith({ V1: [media('a', 1, 4)] }), set('a', 2, { x: 0.5 }));
    expect(clipOf(plain, 'a')).toMatchObject({ transform: { x: 0.5 }, keyframes: {} });

    const state = run(
      plain,
      key('keyframes.add', 'x', 2),
      set('a', 3, { x: 1 }),
      set('a', 3, { x: 2 }),
    );
    expect(clipOf(state, 'a').transform.x).toBe(0.5);
    expect(clipOf(state, 'a').keyframes.x).toEqual([
      { time: S, value: 0.5, curve: 'linear' },
      { time: 2 * S, value: 2, curve: 'linear' },
    ]);
  });

  it('añadir un keyframe no cambia el valor que había', () => {
    const state = run(animated(), {
      type: 'keyframes.setCurve',
      payload: { clipId: 'a', property: 'opacity', time: S, curve: 'linear' },
    });
    const before = opacities(state);
    opacities(run(state, key('keyframes.add', 'opacity', 2))).forEach((value, frame) => {
      expect(value ?? -1).toBeCloseTo(before[frame] ?? -1, 10);
    });
  });

  it('quitar el último deja la propiedad como se veía', () => {
    const state = run(
      animated(),
      key('keyframes.remove', 'opacity', 1),
      set('a', 3, { opacity: 0.25 }),
      key('keyframes.remove', 'opacity', 3),
    );
    expect(clipOf(state, 'a')).toMatchObject({ transform: { opacity: 0.25 }, keyframes: {} });
  });

  it('fuera del clip no hay keyframe que tocar', () => {
    const state = animated();
    for (const time of [0, 5, 9]) {
      expect(run(state, set('a', time, { opacity: 0.5 }))).toBe(state);
      expect(run(state, key('keyframes.add', 'opacity', time))).toBe(state);
    }
  });

  it('un texto no tiene volumen', () => {
    const state = animated();
    expect(run(state, set('t', 1, { volume: 2 }))).toBe(state);
    expect(run(state, key('keyframes.add', 'volume', 1, 't'))).toBe(state);
  });
});

describe('la animación aguanta la edición', () => {
  it.each([1.4, 2, 2.96, 4])('dividir en %f no cambia ningún fotograma', (time) => {
    const state = animated();
    const split = run(state, {
      type: 'clips.split',
      payload: { time: Math.round(time * S), splits: [{ clipId: 'a', newId: 'b' }] },
    });
    expect(clipOf(split, 'b').start).toBe(Math.round(time * S));
    expect(opacities(split)).toEqual(opacities(state));
  });

  it('recortar el inicio no la mueve, y alargarlo la recupera', () => {
    const state = animated();
    const trim = (time: number): Command => ({
      type: 'clips.trim',
      payload: { clipId: 'a', edge: 'start', time: time * S },
    });
    const shorter = run(state, trim(2));
    expect(opacities(shorter).slice(50)).toEqual(opacities(state).slice(50));
    expect(keyframeTimes(clipOf(shorter, 'a'), FRAME)).toEqual([3 * S]);
    expect(run(shorter, trim(1)).document).toEqual(state.document);
  });

  it('mover el clip se la lleva', () => {
    const moved = run(animated(), {
      type: 'clips.move',
      payload: { moves: [{ clipId: 'a', trackId: 'V1', start: 2 * S }] },
    });
    expect(keyframeTimes(clipOf(moved, 'a'), FRAME)).toEqual([2 * S, 4 * S]);
  });

  it('cambiar la velocidad la estira con la imagen', () => {
    const speed = (value: number): Command => ({
      type: 'clips.setSpeed',
      payload: { clipId: 'a', speed: value },
    });
    const state = animated();
    const fast = run(state, speed(2));
    expect(keyframeTimes(clipOf(fast, 'a'), FRAME)).toEqual([S, 2 * S]);
    // Ir y volver no la degrada, ni cuando los keyframes caen entre dos fotogramas.
    const back = run(state, speed(3), speed(0.7), speed(10), speed(1));
    for (const [index, item] of (clipOf(back, 'a').keyframes.opacity ?? []).entries()) {
      const original = clipOf(state, 'a').keyframes.opacity?.[index]?.time ?? NaN;
      expect(Math.abs(item.time - original)).toBeLessThan(FRAME / 1000);
    }
    expect(run(back, key('keyframes.add', 'opacity', 3))).toBe(back);
  });

  it('un keyframe entre dos fotogramas se edita desde el más cercano', () => {
    const state = run(animated(), {
      type: 'clips.setSpeed',
      payload: { clipId: 'a', speed: 1.7 },
    });
    const [, time] = keyframeTimes(clipOf(state, 'a'), FRAME);
    if (time === undefined) throw new Error('Falta el segundo keyframe');
    const edited = run(state, {
      type: 'clips.setProperties',
      payload: { clipId: 'a', time, values: { opacity: 0.5 } },
    });
    expect(clipOf(edited, 'a').keyframes.opacity).toHaveLength(2);
    expect(undo(edited).document).toEqual(state.document);
  });
});
