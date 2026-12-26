import { expect, it } from 'vitest';
import { clipOf, projectWith, run, text } from '../test-project';
import { undo } from './history';

it('iguala el aspecto de una pista sin tocar lo que dice cada texto', () => {
  const start = projectWith({ T1: [text('a', 0, 1), text('b', 1, 1)] });
  const styled = run(
    start,
    { type: 'clips.setText', payload: { clipId: 'a', changes: { color: '#ff0000', size: 0.05 } } },
    { type: 'clips.setProperties', payload: { clipId: 'a', time: 0, values: { y: 0.3 } } },
  );
  const matched = run(styled, { type: 'captions.matchStyle', payload: { clipId: 'a' } });
  const b = clipOf(matched, 'b');
  expect(b).toMatchObject({
    transform: { y: 0.3 },
    text: { content: 'b', color: '#ff0000', size: 0.05 },
  });
  expect(undo(matched).document).toEqual(styled.document);
  // Repetirlo no cambia nada y no gasta un paso de deshacer.
  expect(run(matched, { type: 'captions.matchStyle', payload: { clipId: 'a' } })).toBe(matched);

  const locked = run(styled, {
    type: 'tracks.update',
    payload: { trackId: 'T1', changes: { locked: true } },
  });
  expect(run(locked, { type: 'captions.matchStyle', payload: { clipId: 'a' } })).toBe(locked);
});
