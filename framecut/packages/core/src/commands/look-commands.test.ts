import { describe, expect, it } from 'vitest';
import { evaluate } from '../frame/evaluate';
import { framedSize } from '../frame/framing';
import { neutralFraming } from '../frame/graph';
import type { ClipLayer } from '../frame/graph';
import { curveTable } from '../frame/tone-curve';
import { createTextClip } from '../project/clip';
import type { TextClip } from '../project/clip';
import { currentFilter, FILTER_NAMES } from '../project/filters';
import { projectDocumentSchema } from '../project/schema';
import { TEXT_PRESET_NAMES } from '../project/text-presets';
import { clipOf, media, projectWith, run, S, text } from '../test-project';
import { execute, InvalidCommandError } from './history';
import type { Command, EditState } from './history';

const base = () => projectWith({ V1: [media('a', 0, 4)], T1: [text('t', 1, 2)] });

const layerAt = (state: EditState, id: string, seconds: number) => {
  const layer = evaluate(state.document, seconds * S).layers.find(
    (item): item is ClipLayer => item.kind === 'clip' && item.clipId === id,
  );
  if (!layer) throw new Error('Sin capa');
  return layer;
};

describe('encuadre', () => {
  it('cada lado del recorte se detiene antes del opuesto', () => {
    const state = run(
      base(),
      { type: 'clips.setFraming', payload: { clipId: 'a', changes: {}, crop: { left: 0.6 } } },
      { type: 'clips.setFraming', payload: { clipId: 'a', changes: {}, crop: { right: 0.9 } } },
      { type: 'clips.setFraming', payload: { clipId: 'a', changes: { fit: 'cover' } } },
    );
    expect(layerAt(state, 'a', 0).framing).toMatchObject({ fit: 'cover', crop: { left: 0.6 } });
    expect(layerAt(state, 'a', 0).framing.crop.right).toBeCloseTo(0.35);
    expect(projectDocumentSchema.safeParse(state.document).success).toBe(true);
    const reset = run(state, { type: 'clips.reset', payload: { clipId: 'a', section: 'framing' } });
    expect(layerAt(reset, 'a', 0).framing).toEqual(neutralFraming());
  });

  it('ajusta, llena o deforma lo que queda tras recortar', () => {
    const source = { width: 1920, height: 1080 };
    const vertical = { width: 1080, height: 1920 };
    const size = (changes: object) =>
      framedSize(source, vertical, { ...neutralFraming(), ...changes });
    expect(size({}).width).toBe(1080);
    expect(size({}).height).toBeCloseTo(607.5);
    expect(size({ fit: 'cover' }).height).toBeCloseTo(1920);
    expect(size({ fit: 'cover' }).width).toBeCloseTo(3413.33, 1);
    expect(size({ fit: 'stretch' })).toEqual(vertical);
    const crop = { left: 0.25, right: 0.25, top: 0, bottom: 0 };
    expect(size({ crop }).height).toBeCloseTo(1215);
  });
});

describe('animación de los textos', () => {
  const animated = (entry: object | null, exit: object | null) =>
    projectWith({
      T1: [{ ...text('t', 1, 2), animation: { in: entry, out: exit } } as TextClip],
    });

  it('entra, se queda quieto y sale', () => {
    const state = animated({ type: 'slide-up', duration: S }, { type: 'fade', duration: S / 2 });
    expect(layerAt(state, 't', 1).transform).toMatchObject({ x: 0, y: 0.12, opacity: 0 });
    expect(layerAt(state, 't', 1.5).transform.y).toBeCloseTo(0.12 / 8);
    expect(layerAt(state, 't', 2.2).transform).toMatchObject({ x: 0, y: 0, opacity: 1 });
    expect(layerAt(state, 't', 2.75).transform.opacity).toBeCloseTo(0.5);
  });

  it('escribir no mueve nada, y si no caben las dos cede la de salida', () => {
    const state = animated({ type: 'type', duration: 1.5 * S }, { type: 'fade', duration: 2 * S });
    const layer = layerAt(state, 't', 1.75);
    expect(layer.source).toMatchObject({ reveal: 0.5 });
    expect(layer.transform.opacity).toBe(1);
    expect(layerAt(state, 't', 2.75).transform.opacity).toBeCloseTo(0.5);
  });

  it('al dividir, cada mitad se queda con la de su borde', () => {
    const animation = { type: 'scale', duration: S / 4 } as const;
    const state = run(animated(animation, animation), {
      type: 'clips.split',
      payload: { time: 2 * S, splits: [{ clipId: 't', newId: 'u' }] },
    });
    expect(clipOf(state, 't')).toMatchObject({ animation: { in: animation, out: null } });
    expect(clipOf(state, 'u')).toMatchObject({ animation: { in: null, out: animation } });
  });

  it('todas las plantillas son textos válidos y propios', () => {
    for (const preset of TEXT_PRESET_NAMES) {
      const make = () =>
        createTextClip({ id: 'x', start: 0, duration: 5 * S, preset, content: 'Hola' });
      const state = projectWith({ T1: [make()] });
      expect(projectDocumentSchema.safeParse(state.document).success, preset).toBe(true);
      expect(make().text.shadow === null || make().text.shadow !== make().text.shadow).toBe(true);
    }
  });
});

describe('filtros', () => {
  it('cambian el aspecto, se reconocen y conservan los demás efectos', () => {
    let state = run(
      base(),
      { type: 'clips.setEffect', payload: { clipId: 'a', effect: { type: 'blur', amount: 0.2 } } },
      { type: 'clips.setEffect', payload: { clipId: 'a', effect: { type: 'grain', amount: 1 } } },
    );
    expect(currentFilter(clipOf(state, 'a'))).toBeUndefined();
    for (const filter of [...FILTER_NAMES, null]) {
      state = run(state, { type: 'clips.applyFilter', payload: { clipId: 'a', filter } });
      expect(currentFilter(clipOf(state, 'a'))).toBe(filter);
      expect(clipOf(state, 'a').effects[0]).toEqual({ type: 'blur', amount: 0.2 });
      expect(projectDocumentSchema.safeParse(state.document).success).toBe(true);
    }
    expect(clipOf(state, 'a').effects).toHaveLength(1);
  });
});

describe('curvas', () => {
  it('pasa por los puntos, sin salirse ni invertir los tonos', () => {
    const points = [
      { x: 0, y: 0.1 },
      { x: 0.25, y: 0.15 },
      { x: 0.5, y: 0.9 },
      { x: 1, y: 1 },
    ];
    const table = curveTable(points, 101);
    expect(table[0]).toBe(0.1);
    expect(table[25]).toBeCloseTo(0.15);
    expect(table[50]).toBeCloseTo(0.9);
    table.forEach((value, i) => expect(value).toBeGreaterThanOrEqual(table[i - 1] ?? 0));
    expect(Math.max(...table)).toBeLessThanOrEqual(1);
    expect(curveTable([], 3)).toEqual([0, 0.5, 1]);
  });
});

it('no aplica a un texto lo que es de la imagen, ni al revés, y rechaza lo imposible', () => {
  const chroma = { color: '#00ff00', tolerance: 0.3, softness: 0.1, spill: 0.5 };
  const state = base();
  const ignored: Command[] = [
    { type: 'clips.setFraming', payload: { clipId: 't', changes: { flipX: true } } },
    { type: 'clips.setChroma', payload: { clipId: 't', chroma } },
    {
      type: 'clips.setTextAnimation',
      payload: { clipId: 'a', edge: 'in', animation: { type: 'type', duration: S } },
    },
  ];
  for (const command of ignored) expect(run(state, command)).toBe(state);
  const unordered = [
    { x: 0.5, y: 0 },
    { x: 0.5, y: 1 },
  ];
  expect(() =>
    execute(state, {
      type: 'clips.setCurve',
      payload: { clipId: 'a', channel: 'master', points: unordered },
    }),
  ).toThrow(InvalidCommandError);
});

describe('tablas de color', () => {
  const table = { id: 'l', name: 'Cine', size: 2, data: 'A'.repeat(32) };
  const withLut = () =>
    run(
      base(),
      { type: 'luts.add', payload: table },
      { type: 'clips.setLut', payload: { clipId: 'a', lut: { id: 'l', amount: 0.5 } } },
    );

  it('la tabla se guarda una vez y el clip dice cuánto se nota', () => {
    const state = withLut();
    expect(layerAt(state, 'a', 0).lut).toEqual({ table, amount: 0.5 });
    expect(projectDocumentSchema.safeParse(state.document).success).toBe(true);
    const off = run(state, { type: 'clips.setLut', payload: { clipId: 'a', lut: null } });
    expect(layerAt(off, 'a', 0).lut).toBeUndefined();
    expect(off.document.luts).toHaveLength(1);
  });

  it('al borrarla se quita de los clips', () => {
    const state = run(withLut(), { type: 'luts.remove', payload: { id: 'l' } });
    expect(clipOf(state, 'a').lut).toBeUndefined();
    expect(projectDocumentSchema.safeParse(state.document).success).toBe(true);
  });
});
