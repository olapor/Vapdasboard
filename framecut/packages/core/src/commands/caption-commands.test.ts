import { expect, it } from 'vitest';
import type { CaptionStyle } from '../project/caption-styles';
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

it('aplica una plantilla a toda la pista y la siguiente no deja restos', () => {
  const start = projectWith({ T1: [text('a', 0, 1), text('b', 1, 1)] });
  const apply = (style: CaptionStyle) =>
    ({ type: 'captions.applyStyle', payload: { trackId: 'T1', style } }) as const;
  const viral = run(start, apply('viral'));
  for (const id of ['a', 'b']) {
    expect(clipOf(viral, id)).toMatchObject({
      highlight: { type: 'color' },
      animation: { in: { type: 'scale' } },
      text: { content: id, font: 'anton' },
    });
  }
  expect(run(viral, apply('viral'))).toBe(viral);
  expect(undo(viral).document).toEqual(start.document);
  const clean = clipOf(run(viral, apply('clean')), 'a');
  expect(clean).toMatchObject({
    text: { outline: null, letterSpacing: 0 },
    animation: { in: null },
  });
  expect(clean).not.toHaveProperty('highlight');
});

it('igualar lleva también la palabra resaltada, o su ausencia', () => {
  const start = projectWith({ T1: [text('a', 0, 1), text('b', 1, 1)] });
  const highlight = { type: 'box', color: '#00ff00' } as const;
  const marked = run(
    start,
    { type: 'clips.setHighlight', payload: { clipId: 'a', highlight } },
    { type: 'captions.matchStyle', payload: { clipId: 'a' } },
  );
  expect(clipOf(marked, 'b')).toMatchObject({ highlight });
  const cleared = run(
    marked,
    { type: 'clips.setHighlight', payload: { clipId: 'b', highlight: null } },
    { type: 'captions.matchStyle', payload: { clipId: 'b' } },
  );
  expect(clipOf(cleared, 'a')).not.toHaveProperty('highlight');
});
