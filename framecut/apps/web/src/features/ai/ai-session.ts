import { createStore } from 'zustand/vanilla';
import type { StoreApi } from 'zustand/vanilla';
import type { ProjectDocument } from '@framecut/core';
import type { AiPlatform, AiRequest, PublishResult } from '@framecut/cloud/ai-contract';
import type { EditorSession } from '@/features/editor/session/editor-session';
import { AiRequestError, createAiClient } from './ai-client';
import type { AiClient, AiStatus } from './ai-client';
import { batches, segmentsOf, toSeconds, transcriptOf } from './captions';
import type { Caption } from './captions';
import { rangeOf } from './short';
import type { Range } from './short';

export type AiLanguage = Extract<AiRequest, { kind: 'translate' }>['language'];
export type AiTool = 'publish' | 'captions' | 'moments';

export interface CaptionsJob {
  trackId: string;
  /** `undefined` corrige en el mismo idioma. */
  language: AiLanguage | undefined;
  captions: readonly Caption[];
  /** Respuestas recibidas, en el orden de `captions`. Faltan las últimas si se ha quedado a medias. */
  lines: readonly string[];
}

export interface Moment extends Range {
  title: string;
  reason: string;
  /** El proyecto creado a partir de él. */
  projectId?: string;
}

export interface AiState {
  /** `undefined` mientras se pregunta. `anonymous` si no ha entrado nadie. */
  access: AiStatus | 'anonymous' | 'failed' | undefined;
  busy: AiTool | undefined;
  error: { tool: AiTool; code: string } | undefined;
  publish: { platform: AiPlatform; result: PublishResult } | undefined;
  captions: CaptionsJob | undefined;
  /** `source` es el montaje en el que se buscaron. */
  moments: { source: ProjectDocument['tracks']; found: readonly Moment[] } | undefined;
}

export interface AiSession {
  store: StoreApi<AiState>;
  refresh: () => Promise<void>;
  publish: (
    captions: readonly Caption[],
    platform: AiPlatform,
    language: AiLanguage,
  ) => Promise<void>;
  startCaptions: (job: Omit<CaptionsJob, 'lines'>) => Promise<void>;
  /** Pide lo que quedó sin hacer. */
  continueCaptions: () => Promise<void>;
  dropCaptions: () => void;
  findMoments: (
    captions: readonly Caption[],
    source: ProjectDocument['tracks'],
    language: AiLanguage,
  ) => Promise<void>;
  markCreated: (moment: Moment, projectId: string) => void;
  cancel: () => void;
}

/**
 * Lo pedido a la IA en un proyecto abierto. Vive fuera del diálogo: cada respuesta ha gastado un uso, y
 * cerrarlo o cambiar de panel no debe perderla.
 */
export function createAiSession(client: AiClient): AiSession {
  const store = createStore<AiState>(() => ({
    access: undefined,
    busy: undefined,
    error: undefined,
    publish: undefined,
    captions: undefined,
    moments: undefined,
  }));
  let running: AbortController | undefined;

  const ask: AiClient['ask'] = async (request, signal) => {
    const answer = await client.ask(request, signal);
    const { used, limit } = answer;
    store.setState(({ access }) =>
      typeof access === 'object' ? { access: { ...access, used, limit } } : {},
    );
    return answer;
  };

  const run = async (tool: AiTool, work: (signal: AbortSignal) => Promise<void>) => {
    if (running) return;
    const controller = new AbortController();
    running = controller;
    store.setState({ busy: tool, error: undefined });
    try {
      await work(controller.signal);
    } catch (error) {
      if (!controller.signal.aborted) {
        if (!(error instanceof AiRequestError)) console.error(error);
        const code = error instanceof AiRequestError ? error.code : 'unknown';
        store.setState({ error: { tool, code } });
      }
      // Quizá el fallo no ha gastado el uso, o el plan ha cambiado.
      void refresh();
    } finally {
      running = undefined;
      store.setState({ busy: undefined });
    }
  };

  const refresh = async () => {
    try {
      store.setState({ access: await client.status() });
    } catch (error) {
      const signedOut = error instanceof AiRequestError && error.code === 'not_authenticated';
      // Si ya se sabía, un corte pasajero no debe esconder lo que hay en pantalla.
      store.setState(({ access }) =>
        signedOut
          ? { access: 'anonymous' }
          : typeof access === 'object'
            ? {}
            : { access: 'failed' },
      );
    }
  };

  const continueCaptions = () =>
    run('captions', async (signal) => {
      const job = store.getState().captions;
      if (!job) return;
      for (const batch of batches(job.captions.slice(job.lines.length))) {
        const lines = batch.map(({ text }) => text);
        const { result } = await (job.language === undefined
          ? ask({ kind: 'fix', lines }, signal)
          : ask({ kind: 'translate', language: job.language, lines }, signal));
        // Una respuesta que no casa se aplicaría a los subtítulos equivocados.
        if (result.lines.length !== batch.length) throw new AiRequestError('ai_bad_result');
        store.setState(({ captions }) => ({
          captions: captions && { ...captions, lines: [...captions.lines, ...result.lines] },
        }));
      }
    });

  return {
    store,
    refresh,
    publish: (captions, platform, language) =>
      run('publish', async (signal) => {
        const transcript = transcriptOf(segmentsOf(captions).segments);
        const { result } = await ask({ kind: 'publish', platform, language, transcript }, signal);
        store.setState({ publish: { platform, result } });
      }),
    async startCaptions(job) {
      if (running) return;
      store.setState({ captions: { ...job, lines: [] } });
      await continueCaptions();
    },
    continueCaptions,
    dropCaptions: () => store.setState({ captions: undefined }),
    findMoments: (captions, source, language) =>
      run('moments', async (signal) => {
        const { segments } = segmentsOf(captions);
        const { result } = await ask(
          { kind: 'moments', language, segments: segments.map(toSeconds) },
          signal,
        );
        const found = result.moments.flatMap(({ first, last, title, reason }): Moment[] => {
          const range = rangeOf(segments, first, last);
          return range ? [{ ...range, title, reason }] : [];
        });
        if (found.length === 0) throw new AiRequestError('ai_bad_result');
        store.setState({ moments: { source, found } });
      }),
    markCreated: (moment, projectId) =>
      store.setState(({ moments }) => ({
        moments: moments && {
          ...moments,
          found: moments.found.map((other) => (other === moment ? { ...other, projectId } : other)),
        },
      })),
    cancel: () => running?.abort(),
  };
}

const sessions = new WeakMap<EditorSession, AiSession>();

export function aiSessionOf(session: EditorSession): AiSession {
  const known = sessions.get(session) ?? createAiSession(createAiClient());
  sessions.set(session, known);
  return known;
}
