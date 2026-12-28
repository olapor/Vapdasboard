import { expect, it } from 'vitest';
import type { Asset } from '../project/asset';
import { createMediaClip } from '../project/clip';
import { createProject } from '../project/create';
import { FLICKS_PER_SECOND as S } from '../time';
import { media, projectWith, run } from '../test-project';
import { audioSegments } from './audio';
import { evaluate } from './evaluate';

const video: Asset = {
  kind: 'video',
  id: 'v',
  name: 'v',
  bytes: 1,
  duration: 10 * S,
  width: 4,
  height: 2,
  averageFrameRate: 25,
  videoCodec: 'H.264',
  audio: { codec: 'AAC', channels: 1, sampleRate: 48000 },
};

const project = createProject({ name: 'x' }, { createId: () => 'id', now: new Date(0) });
const document = {
  ...project,
  assets: { v: video },
  tracks: project.tracks.map((track) => ({
    ...track,
    clips:
      track.kind === 'video'
        ? [
            createMediaClip({
              id: 'c',
              assetId: 'v',
              start: S,
              duration: S,
              sourceIn: S,
              sourceOut: 3 * S,
              speed: 2,
            }),
          ]
        : [],
  })),
};

it('muestra el instante del original que corresponde, con el final excluido', () => {
  expect(evaluate(document, 0).layers).toEqual([]);
  expect(evaluate(document, 1.5 * S).layers).toMatchObject([
    { clipId: 'c', source: { kind: 'video', time: 2 * S } },
  ]);
  expect(evaluate(document, 2 * S).layers).toEqual([]);
});

it('ocultar quita la imagen y silenciar quita el sonido, por separado', () => {
  const change = (changes: object) => ({
    ...document,
    tracks: document.tracks.map((track) => ({ ...track, ...changes })),
  });
  expect(evaluate(change({ hidden: true }), S).layers).toEqual([]);
  expect(audioSegments(change({ hidden: true }))).toHaveLength(1);
  expect(audioSegments(change({ muted: true }))).toEqual([]);
  expect(evaluate(change({ muted: true }), S).layers).toHaveLength(1);
});

it('una imagen entra con su animación, salvo si ya hay una transición', () => {
  const animation = { in: { type: 'slide-up' as const, duration: S / 2 }, out: null };
  const state = projectWith({ V1: [media('a', 0, 2), media('b', 2, 2, { animation })] });
  const opacity = (from: typeof state) => {
    const [layer] = evaluate(from.document, 2 * S + S / 4).layers;
    return layer?.kind === 'clip' ? layer.transform.opacity : undefined;
  };
  expect(opacity(state)).toBeCloseTo(0.5);
  const joined = run(state, {
    type: 'transitions.set',
    payload: { from: 'a', type: 'dissolve', duration: S / 5 },
  });
  expect(opacity(joined)).toBe(1);
});
