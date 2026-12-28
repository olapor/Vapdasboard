import { describe, expect, it, vi } from 'vitest';
import {
  createEditState,
  createMediaClip,
  createProject,
  createTextClip,
  execute,
  FLICKS_PER_SECOND as S,
  parseProjectDocument,
  projectDuration,
  undo,
} from '@framecut/core';
import type { Asset, Command, ProjectDocument, TextClip } from '@framecut/core';
import { AI_LIMITS, aiRequestSchema } from '@framecut/cloud/ai-contract';
import { AiRequestError, createAiClient } from './ai-client';
import type { AiClient } from './ai-client';
import { createAiSession } from './ai-session';
import {
  batches,
  captionsOf,
  changesIn,
  rewriteCommand,
  segmentsOf,
  toSeconds,
  transcriptOf,
  translationCommands,
} from './captions';
import type { Caption } from './captions';
import { createShort, rangeOf } from './short';

const caption = (id: string, start: number, end: number, text = id): Caption => ({
  ...{ id, text },
  start: start * S,
  end: end * S,
});
const many = (count: number, text = 'una frase cualquiera') =>
  Array.from({ length: count }, (_, at) => caption(String(at), at, at + 1, text));

const video: Asset = {
  kind: 'video',
  ...{ id: 'video', name: 'v.mp4', bytes: 1, duration: 60 * S, width: 1920, height: 1080 },
  ...{ averageFrameRate: 25, videoCodec: 'H.264', audio: null },
};
const newId = () => crypto.randomUUID();
const context = () => ({ createId: newId, now: new Date(0) });

function project(texts: TextClip[]): ProjectDocument {
  const base = createProject({ name: 'Original' }, context());
  const timing = { start: 0, duration: 60 * S, sourceIn: 0, sourceOut: 60 * S, speed: 1 };
  const [audio, picture] = base.tracks;
  if (!audio || !picture) throw new Error('Faltan pistas');
  const clip = createMediaClip({ id: 'plano', assetId: 'video', ...timing });
  return {
    ...base,
    assets: { video },
    tracks: [
      audio,
      { ...picture, locked: true, clips: [clip] },
      { ...audio, id: 'T1', name: 'T1', kind: 'text', clips: texts },
    ],
  };
}
const text = (id: string, start: number, duration: number, content = id): TextClip =>
  createTextClip({
    ...{ id, content, preset: 'subtitle' },
    start: start * S,
    duration: duration * S,
  });
const textsOf = (document: ProjectDocument, trackId: string) =>
  document.tracks
    .find(({ id }) => id === trackId)
    ?.clips.flatMap((clip) => (clip.kind === 'text' ? [clip.text.content] : []));

describe('lo que se envía', () => {
  it('reparte los subtítulos en peticiones que el servidor acepta, sin perder ninguno', () => {
    for (const captions of [many(300), many(20, 'x'.repeat(1900)), many(1)]) {
      const groups = batches(captions);
      expect(groups.flat()).toEqual(captions);
      for (const group of groups) {
        const lines = group.map((item) => item.text);
        expect(aiRequestSchema.safeParse({ kind: 'fix', lines }).success).toBe(true);
      }
    }
    expect(batches(many(300))).toHaveLength(3);
    expect(batches([])).toEqual([]);
  });

  it('junta en frases, por la puntuación y las pausas', () => {
    const { segments, complete } = segmentsOf([
      caption('a', 0, 1, 'Hoy vamos a ver\ncómo'),
      caption('b', 1, 2, 'se hace un corto.'),
      caption('c', 2, 3, 'Primero, el sonido'),
      caption('d', 5, 6, 'y después la imagen'),
    ]);
    expect(complete).toBe(true);
    expect(segments).toEqual([
      { start: 0, end: 2 * S, text: 'Hoy vamos a ver cómo se hace un corto.' },
      { start: 2 * S, end: 3 * S, text: 'Primero, el sonido' },
      { start: 5 * S, end: 6 * S, text: 'y después la imagen' },
    ]);
  });

  it('de un vídeo muy largo envía lo que cabe, y lo dice', () => {
    for (const captions of [
      many(5000),
      many(5000, `${'x'.repeat(200)}.`),
      Array.from({ length: 2000 }, (_, at) => caption(String(at), at * 3, at * 3 + 1)),
    ]) {
      const { segments, complete } = segmentsOf(captions);
      expect(complete).toBe(false);
      const [transcript, language] = [transcriptOf(segments), 'es'];
      const platform = 'tiktok';
      expect(transcript.length).toBeGreaterThan(1000);
      expect(transcript.length).toBeLessThanOrEqual(AI_LIMITS.transcriptCharacters);
      for (const request of [
        { kind: 'moments', language, segments: segments.map(toSeconds) },
        { kind: 'publish', platform, language, transcript },
      ]) {
        expect(aiRequestSchema.safeParse(request).error).toBeUndefined();
      }
    }
  });
});

describe('aplicar los subtítulos', () => {
  const run = (document: ProjectDocument, commands: Command[]) =>
    commands.reduce(
      (state, command) => execute(state, command, { mergeKey: 'ia' }),
      createEditState(document),
    );

  it('corrige solo lo que cambia y lo que nadie ha tocado mientras tanto', () => {
    const timed: TextClip = { ...text('a', 0, 2, 'hola que tal'), words: [0, S, S + 5] };
    const document = project([timed, text('b', 2, 1), text('vacío', 3, 1, ' '), text('c', 4, 1)]);
    const track = document.tracks[2];
    if (!track) throw new Error('Falta la pista');
    const captions = captionsOf(track);
    expect(captions.map(({ id }) => id)).toEqual(['a', 'b', 'c']);
    const changes = changesIn(captions, ['Hola, ¿qué tal?', 'b', 'C.']);
    expect(changes).toHaveLength(2);
    const edited = run(document, [
      { type: 'clips.setText', payload: { clipId: 'c', changes: { content: 'a mano' } } },
    ]).document;
    const state = run(edited, [rewriteCommand(edited, changes)]);
    expect(textsOf(state.document, 'T1')).toEqual(['Hola, ¿qué tal?', 'b', ' ', 'a mano']);
    expect(state.document.tracks[2]?.clips[0]).toMatchObject({ words: timed.words });
    expect(undo(state).document).toEqual(edited);
  });

  it('la traducción es otra pista con los mismos tiempos, y se deshace de una vez', () => {
    const highlight = { type: 'color', color: '#ff0000' } as const;
    const styled: TextClip = { ...text('a', 0, 2), words: [0], highlight };
    const document = project([styled, text('b', 2, 1)]);
    const track = document.tracks[2];
    if (!track) throw new Error('Falta la pista');
    const rewrites = captionsOf(track).map((item) => ({ caption: item, text: `en ${item.text}` }));
    const options = { trackId: 'nueva', createId: newId, hide: 'T1' };
    const state = run(document, translationCommands(document, rewrites, options));
    expect(textsOf(state.document, 'nueva')).toEqual(['en a', 'en b']);
    expect(textsOf(state.document, 'T1')).toEqual(['a', 'b']);
    const [original, added] = state.document.tracks.slice(2);
    expect(original?.hidden).toBe(true);
    expect(added?.clips.map(({ start, duration }) => [start, duration])).toEqual(
      original?.clips.map(({ start, duration }) => [start, duration]),
    );
    expect(added?.clips[0]).toMatchObject({ highlight });
    expect(added?.clips[0]).not.toHaveProperty('words');
    expect(parseProjectDocument(state.document).ok).toBe(true);
    expect(undo(state).document).toEqual(document);
    expect(translationCommands(project([]), rewrites, options)).toEqual([]);
  });
});

describe('un corto', () => {
  const segments = [
    { start: 0, end: 10 * S, text: 'a' },
    { start: 10.5 * S, end: 20 * S, text: 'b' },
    { start: 30 * S, end: 40 * S, text: 'c' },
  ];

  it('deja aire alrededor sin llegar a las frases de al lado', () => {
    expect(rangeOf(segments, 1, 1)).toEqual({
      start: Math.round(10.3 * S),
      end: Math.round(20.4 * S),
    });
    expect(rangeOf(segments, 0, 0)).toEqual({ start: 0, end: Math.round(10.4 * S) });
    expect(rangeOf(segments, 2, 1)).toBeUndefined();
    expect(rangeOf(segments, 0, 3)).toBeUndefined();
  });

  it('es un proyecto nuevo, vertical y recortado, y el original no cambia', () => {
    const document = project([text('antes', 0, 5), text('dentro', 12, 3)]);
    const before = structuredClone(document);
    const short = createShort(document, { start: 10 * S, end: 25 * S }, 'x'.repeat(200), context());
    if (!short) throw new Error('Tenía que crearse');
    expect(document).toEqual(before);
    expect(parseProjectDocument(short).ok).toBe(true);
    expect(short.id).not.toBe(document.id);
    expect(short.name).toHaveLength(120);
    expect(short.settings).toMatchObject({ width: 1080, height: 1920 });
    expect(projectDuration(short)).toBe(15 * S);
    const [, picture, captions] = short.tracks;
    // También la pista bloqueada llena el cuadro, y sigue bloqueada.
    expect(picture).toMatchObject({ locked: true, clips: [{ framing: { fit: 'cover' } }] });
    expect(captions?.clips).toMatchObject([{ start: 2 * S, text: { content: 'dentro' } }]);
  });

  it('no crea nada si ahí ya no queda montaje', () => {
    const range = { start: 70 * S, end: 80 * S };
    expect(createShort(project([]), range, 'x', context())).toBeUndefined();
  });
});

describe('lo pedido en un proyecto', () => {
  const plans = [{ id: 'pro' as const, limit: 100 }];
  const lines = (request: { lines: string[] }) => ({
    result: { lines: request.lines.map((line) => line.toUpperCase()) },
    ...{ used: 1, limit: 100 },
  });
  const setup = (ask: (request: never, signal: AbortSignal) => Promise<unknown>) => {
    const status = vi.fn(() => Promise.resolve({ used: 0, limit: 100, plans }));
    const session = createAiSession({ status, ask } as unknown as AiClient);
    return { session, status, state: () => session.store.getState() };
  };
  const job = { trackId: 'T1', language: undefined, captions: many(300) };

  it('si falla a medias conserva lo recibido y sigue por donde iba', async () => {
    let calls = 0;
    const { session, state } = setup((request) => {
      calls += 1;
      if (calls === 2) return Promise.reject(new AiRequestError('ai_overloaded'));
      return Promise.resolve(lines(request));
    });
    await session.refresh();
    await session.startCaptions(job);
    expect(state().captions?.lines).toHaveLength(120);
    expect(state()).toMatchObject({
      busy: undefined,
      error: { tool: 'captions', code: 'ai_overloaded' },
    });
    await session.continueCaptions();
    expect(state().captions?.lines).toHaveLength(300);
    expect(state().error).toBeUndefined();
    expect(calls).toBe(4);
  });

  it('cancelar no enseña un error, y no se piden dos cosas a la vez', async () => {
    const ask = vi.fn(
      (_: never, signal: AbortSignal) =>
        new Promise((_done, reject) => {
          signal.addEventListener('abort', () => reject(signal.reason as Error));
        }),
    );
    const { session, state } = setup(ask);
    const first = session.startCaptions(job);
    await session.publish(job.captions, 'youtube', 'es');
    expect(ask).toHaveBeenCalledTimes(1);
    expect(state().busy).toBe('captions');
    session.cancel();
    await first;
    expect(state()).toMatchObject({ busy: undefined, error: undefined });
  });

  it('distingue no haber entrado de no poder preguntar, y un corte no borra lo que se sabía', async () => {
    const { session, status, state } = setup(() => Promise.reject(new Error()));
    status.mockRejectedValueOnce(new AiRequestError('not_authenticated'));
    await session.refresh();
    expect(state().access).toBe('anonymous');
    status.mockRejectedValueOnce(new AiRequestError('offline'));
    await session.refresh();
    expect(state().access).toBe('failed');
    await session.refresh();
    status.mockRejectedValueOnce(new AiRequestError('offline'));
    await session.refresh();
    expect(state().access).toMatchObject({ limit: 100 });
  });
});

describe('hablar con el servidor', () => {
  const answering = (status: number, body: string) =>
    createAiClient(() => Promise.resolve(new Response(body, { status })));
  const signal = new AbortController().signal;
  const ask = (client: AiClient) => client.ask({ kind: 'fix', lines: ['a'] }, signal);

  it('comprueba la forma de lo que llega y traduce los fallos a un código', async () => {
    const good = '{"used":1,"limit":30,"result":{"lines":["A"]}}';
    expect(await ask(answering(200, good))).toEqual({
      ...{ used: 1, limit: 30 },
      result: { lines: ['A'] },
    });
    await expect(ask(answering(200, '{"used":1,"limit":30}'))).rejects.toThrow();
    const cases: [number, string, string][] = [
      [403, '{"error":"ai_quota_exceeded"}', 'ai_quota_exceeded'],
      [502, '<html>', 'unavailable'],
    ];
    for (const [status, body, code] of cases) {
      await expect(ask(answering(status, body))).rejects.toMatchObject({ code });
    }
    const offline = createAiClient(() => Promise.reject(new TypeError('red')));
    await expect(ask(offline)).rejects.toMatchObject({ code: 'offline' });
  });
});
