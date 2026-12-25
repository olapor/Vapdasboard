import { describe, expect, it } from 'vitest';
import type { Asset } from '../project/asset';
import { createProject } from '../project/create';
import {
  closeGesture,
  createEditState,
  execute,
  HISTORY_LIMIT,
  InvalidCommandError,
  redo,
  undo,
} from './history';
import type { Command, CommandType } from './history';

const image = (id: string): Asset => ({
  kind: 'image',
  id,
  name: `${id}.png`,
  bytes: 10,
  width: 40,
  height: 30,
});

const initial = () => {
  const project = createProject({ name: 'Corto' }, { createId: () => 'id', now: new Date(0) });
  return createEditState({ ...project, assets: { existente: image('existente') } });
};

/** Un ejemplo por comando. Al ser un Record, añadir un comando sin ejemplo no compila. */
const samples: { [T in CommandType]: Extract<Command, { type: T }> } = {
  'project.rename': { type: 'project.rename', payload: { name: 'Largo' } },
  'project.updateSettings': {
    type: 'project.updateSettings',
    payload: { width: 1080, height: 1920, frameRate: { num: 30000, den: 1001 } },
  },
  'assets.add': { type: 'assets.add', payload: { assets: [image('nuevo')] } },
  'assets.remove': { type: 'assets.remove', payload: { ids: ['existente'] } },
};

const background = (value: string): Command => ({
  type: 'project.updateSettings',
  payload: { background: value },
});

describe.each(Object.values(samples))('$type', (command) => {
  it('es reversible y repetible', () => {
    const before = initial();
    const after = execute(before, command);
    expect(after.document).not.toEqual(before.document);
    expect(undo(after).document).toEqual(before.document);
    expect(redo(undo(after)).document).toEqual(after.document);
  });

  it('repetirlo sin cambios no ensucia el historial', () => {
    const once = execute(initial(), command);
    expect(execute(once, command)).toBe(once);
  });
});

describe('historial', () => {
  it('un comando nuevo descarta lo rehacible', () => {
    const undone = undo(execute(initial(), samples['project.rename']));
    expect(undone.future).toHaveLength(1);
    expect(execute(undone, background('#ffffff')).future).toHaveLength(0);
  });

  it('deshacer y rehacer sin entradas devuelve el mismo estado', () => {
    const state = initial();
    expect(undo(state)).toBe(state);
    expect(redo(state)).toBe(state);
  });

  it('funde un gesto continuo en una sola entrada', () => {
    let state = initial();
    for (const color of ['#111111', '#222222', '#333333']) {
      state = execute(state, background(color), { mergeKey: 'fondo' });
    }
    expect(state.past).toHaveLength(1);
    const undone = undo(state);
    expect(undone.document.settings.background).toBe('#000000');
    expect(redo(undone).document.settings.background).toBe('#333333');
  });

  it('no funde gestos distintos aunque compartan clave', () => {
    const first = execute(initial(), background('#111111'), { mergeKey: 'fondo' });
    const second = execute(closeGesture(first), background('#222222'), { mergeKey: 'fondo' });
    expect(second.past).toHaveLength(2);
    expect(undo(second).document.settings.background).toBe('#111111');
  });

  it('un comando intermedio cierra el gesto', () => {
    let state = execute(initial(), background('#111111'), { mergeKey: 'fondo' });
    state = execute(state, samples['project.rename']);
    state = execute(state, background('#222222'), { mergeKey: 'fondo' });
    expect(state.past).toHaveLength(3);
  });

  it('no funde con una entrada recuperada al rehacer', () => {
    let state = execute(initial(), background('#111111'), { mergeKey: 'fondo' });
    state = redo(undo(state));
    state = execute(state, background('#222222'), { mergeKey: 'fondo' });
    expect(state.past).toHaveLength(2);
  });

  it('limita su tamaño', () => {
    let state = initial();
    for (let i = 0; i < HISTORY_LIMIT + 5; i++) {
      state = execute(state, { type: 'project.rename', payload: { name: `n${i}` } });
    }
    expect(state.past).toHaveLength(HISTORY_LIMIT);
  });

  it('rechaza contenido no válido sin tocar el documento', () => {
    const state = initial();
    expect(() => execute(state, { type: 'project.rename', payload: { name: '' } })).toThrow(
      InvalidCommandError,
    );
    expect(state.document.name).toBe('Corto');
  });

  it('ignora los ajustes sin definir', () => {
    const state = initial();
    const command: Command = { type: 'project.updateSettings', payload: { background: undefined } };
    expect(execute(state, command)).toBe(state);
  });

  it('comparte por referencia lo que no cambia', () => {
    const before = initial();
    const after = execute(before, background('#ffffff'));
    expect(after.document.tracks).toBe(before.document.tracks);
  });
});
