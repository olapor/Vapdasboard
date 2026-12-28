import { expect, it } from 'vitest';
import { undo } from '../commands/history';
import type { TextClip } from '../project/clip';
import { clipOf, projectWith, run, text } from '../test-project';
import { sameWordPlaces } from './rewrite';

it('los tiempos valen si cada palabra sigue en su sitio', () => {
  const same = (before: string, after: string, timed = before.split(' ').length) =>
    sameWordPlaces(before, after, timed);
  expect(same('hola que tal', 'Hola, ¿qué tal?')).toBe(true);
  expect(same('no lo valla a hacer', 'No lo vaya a hacer.')).toBe(true);
  expect(same('haber si vienes', 'A ver si vienes')).toBe(false);
  // Hay las mismas, pero «si» ahora es la tercera.
  expect(same('haber si tan bien', 'a ver si también')).toBe(false);
  expect(same('hola que tal', 'Hola, qué tal', 2)).toBe(false);
});

it('reescribe varios de una vez y se deshace de una vez', () => {
  const timed: TextClip = { ...text('uno dos', 0, 1), words: [0, 10] };
  const joined: TextClip = { ...text('haber si', 1, 1), words: [0, 10] };
  const start = projectWith({ T1: [timed, joined, text('c', 2, 1)] });
  const rewritten = run(start, {
    type: 'captions.rewrite',
    payload: {
      items: [
        { clipId: 'uno dos', content: 'Uno, dos.' },
        { clipId: 'haber si', content: 'A ver si' },
        { clipId: 'c', content: 'c' },
        { clipId: 'no existe', content: 'x' },
      ],
    },
  });
  expect(clipOf(rewritten, 'uno dos')).toMatchObject({
    text: { content: 'Uno, dos.' },
    words: [0, 10],
    start: timed.start,
  });
  expect(clipOf(rewritten, 'haber si')).toMatchObject({ text: { content: 'A ver si' } });
  expect(clipOf(rewritten, 'haber si')).not.toHaveProperty('words');
  expect(rewritten.past).toHaveLength(1);
  expect(undo(rewritten).document).toEqual(start.document);
});
