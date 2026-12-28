import { describe, expect, it } from 'vitest';
import { evaluate } from '../frame/evaluate';
import { IDENTITY_TRANSFORM, NEUTRAL_COLOR } from '../frame/graph';
import { clipOf, media, projectWith, run, S, text, trackOf } from '../test-project';
import { execute, InvalidCommandError, undo } from './history';
import type { Command } from './history';

const base = () => projectWith({ V1: [media('a', 0, 4)], T1: [text('t', 1, 2)] });

it('lo que se edita llega a la imagen', () => {
  const state = run(
    base(),
    { type: 'clips.setColor', payload: { clipId: 'a', changes: { contrast: -0.5, tint: 1 } } },
    { type: 'clips.setEffect', payload: { clipId: 'a', effect: { type: 'grain', amount: 0.2 } } },
    { type: 'clips.setEffect', payload: { clipId: 'a', effect: { type: 'blur', amount: 1 } } },
    { type: 'clips.setEffect', payload: { clipId: 'a', effect: { type: 'grain', amount: 0.4 } } },
    { type: 'clips.setText', payload: { clipId: 't', changes: { font: 'serif', align: 'left' } } },
    { type: 'clips.setProperties', payload: { clipId: 't', time: 0, values: { rotation: 90 } } },
  );
  expect(evaluate(state.document, S).layers).toMatchObject([
    {
      clipId: 'a',
      transform: IDENTITY_TRANSFORM,
      color: { ...NEUTRAL_COLOR, contrast: -0.5, tint: 1 },
      effects: [
        { type: 'grain', amount: 0.4 },
        { type: 'blur', amount: 1 },
      ],
    },
    {
      clipId: 't',
      transform: { rotation: 90 },
      source: { kind: 'text', text: { content: 't', font: 'serif', align: 'left' } },
    },
  ]);
});

it('un arrastre de deslizador es un solo deshacer', () => {
  let state = base();
  const before = state.document;
  for (let value = 1; value <= 20; value++) {
    state = execute(
      state,
      { type: 'clips.setColor', payload: { clipId: 'a', changes: { exposure: value / 20 } } },
      { mergeKey: 'a-exposure' },
    );
  }
  expect(state.past).toHaveLength(1);
  expect(undo(state).document).toEqual(before);
});

it('restablecer una sección no toca las demás y conserva el texto escrito', () => {
  const state = run(
    base(),
    { type: 'keyframes.add', payload: { clipId: 'a', property: 'x', time: S } },
    { type: 'keyframes.add', payload: { clipId: 'a', property: 'volume', time: S } },
    { type: 'clips.setColor', payload: { clipId: 'a', changes: { exposure: 1 } } },
    { type: 'clips.reset', payload: { clipId: 'a', section: 'transform' } },
    { type: 'clips.setText', payload: { clipId: 't', changes: { content: 'Hola', size: 0.3 } } },
    { type: 'clips.reset', payload: { clipId: 't', section: 'text' } },
  );
  const clip = clipOf(state, 'a');
  expect(Object.keys(clip.keyframes)).toEqual(['volume']);
  expect(clip.color.exposure).toBe(1);
  expect(clipOf(state, 't')).toMatchObject({ text: { content: 'Hola', size: 0.12 } });
});

describe('textos en la timeline', () => {
  it('se recortan sin límite, se dividen y se mueven solo entre pistas de texto', () => {
    const state = run(
      base(),
      { type: 'clips.trim', payload: { clipId: 't', edge: 'end', time: 600 * S } },
      { type: 'clips.trim', payload: { clipId: 't', edge: 'start', time: 0 } },
      { type: 'clips.split', payload: { time: 300 * S, splits: [{ clipId: 't', newId: 'u' }] } },
      { type: 'assets.remove', payload: { ids: ['video'] } },
    );
    expect(trackOf(state, 'T1').clips.map((c) => [c.id, c.start / S, c.duration / S])).toEqual([
      ['t', 0, 300],
      ['u', 300, 300],
    ]);
    for (const trackId of ['V1', 'A1']) {
      const move: Command = {
        type: 'clips.move',
        payload: { moves: [{ clipId: 't', trackId, start: 0 }] },
      };
      expect(run(state, move)).toBe(state);
    }
    const video = media('z', 0, 1, { assetId: 'image' });
    const add: Command = {
      type: 'clips.add',
      payload: { items: [{ trackId: 'T1', clip: video }] },
    };
    expect(run(state, add)).toBe(state);
  });
});

it('una pista bloqueada no admite ningún cambio en sus clips', () => {
  const locked = run(base(), {
    type: 'tracks.update',
    payload: { trackId: 'V1', changes: { locked: true } },
  });
  const commands: Command[] = [
    { type: 'clips.setProperties', payload: { clipId: 'a', time: 0, values: { x: 1 } } },
    { type: 'clips.setColor', payload: { clipId: 'a', changes: { tint: 1 } } },
    { type: 'clips.setEffect', payload: { clipId: 'a', effect: { type: 'blur', amount: 1 } } },
    { type: 'clips.setFade', payload: { clipId: 'a', edge: 'fadeIn', duration: S } },
    { type: 'keyframes.add', payload: { clipId: 'a', property: 'x', time: 0 } },
  ];
  for (const command of commands) expect(run(locked, command)).toBe(locked);
});

it('rechaza valores fuera de rango', () => {
  const invalid: Command[] = [
    { type: 'clips.setProperties', payload: { clipId: 'a', time: 0, values: { scale: 0 } } },
    { type: 'clips.setProperties', payload: { clipId: 'a', time: 0, values: { volume: 2.1 } } },
    { type: 'clips.setColor', payload: { clipId: 'a', changes: { tint: -2 } } },
    { type: 'clips.setText', payload: { clipId: 't', changes: { color: 'red' } } },
  ];
  for (const command of invalid) {
    expect(() => execute(base(), command)).toThrow(InvalidCommandError);
  }
});
