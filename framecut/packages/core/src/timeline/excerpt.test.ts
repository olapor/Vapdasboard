import { expect, it } from 'vitest';
import { deepCopy } from '../project/deep-copy';
import { projectDocumentSchema } from '../project/schema';
import type { TextClip } from '../project/clip';
import { clipOf, FRAME, media, projectWith, run, S, text } from '../test-project';
import { createEditState } from '../commands/history';
import { excerpt } from './excerpt';

it('se queda con un tramo, que empieza en cero, sin tocar el original', () => {
  const words: TextClip = { ...text('t', 3, 4), words: [0, S, 3 * S] };
  const state = run(
    projectWith({
      V1: [media('a', 0, 4), media('b', 4, 4, { sourceIn: S })],
      A1: [media('m', 0, 8, { assetId: 'audio', audio: { volume: 1, fadeIn: S, fadeOut: S } })],
      T1: [text('antes', 0, 1), words, text('después', 9, 1)],
    }),
    { type: 'transitions.set', payload: { from: 'a', type: 'dissolve', duration: S / 2 } },
    { type: 'markers.set', payload: { time: S, marked: true } },
    { type: 'markers.set', payload: { time: 5 * S, marked: true } },
  );
  const before = deepCopy(state.document);
  const part = excerpt(state.document, 2 * S + 1, 6 * S);
  expect(state.document).toEqual(before);
  expect(projectDocumentSchema.safeParse(part).error).toBeUndefined();

  const cut = createEditState(part);
  expect(clipOf(cut, 'a')).toMatchObject({ start: 0, duration: 2 * S, sourceIn: 2 * S });
  expect(clipOf(cut, 'b')).toMatchObject({ start: 2 * S, duration: 2 * S, sourceIn: S });
  // Los bordes nuevos no heredan los fundidos.
  expect(clipOf(cut, 'm')).toMatchObject({ audio: { fadeIn: 0, fadeOut: 0 }, duration: 4 * S });
  expect(clipOf(cut, 't')).toMatchObject({ start: S, duration: 3 * S, words: [0, S, 3 * S] });
  expect(part.tracks.flatMap(({ clips }) => clips)).toHaveLength(4);
  expect(part.tracks[1]?.transitions).toHaveLength(1);
  expect(part.markers).toEqual([3 * S]);
  expect(Object.keys(part.assets)).toEqual(['video', 'audio']);
});

it('recorta por los dos lados un clip que abarca el tramo entero', () => {
  const { document } = projectWith({ V1: [media('a', 0, 10)] });
  const part = createEditState(excerpt(document, 3 * S, 3 * S + FRAME));
  expect(clipOf(part, 'a')).toMatchObject({ start: 0, duration: FRAME, sourceIn: 3 * S });
});
