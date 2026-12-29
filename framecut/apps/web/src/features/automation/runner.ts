import { createStore } from 'zustand/vanilla';
import type { StoreApi } from 'zustand/vanilla';
import type { Asset, ProjectDocument, SpokenWord, TimeRange } from '@framecut/core';
import { FLICKS_PER_SECOND, MAX_NAME_LENGTH } from '@framecut/core';
import { MediaError, PEAKS_PER_SECOND } from '@framecut/engine';
import type { MediaErrorCode } from '@framecut/engine';
import { mediaStore, projectRepository } from '@/data';
import { holdEditingLock } from '@/data/media-store';
import type { Destination } from '@/features/editor/export/destination';
import { removeStaleExports } from '@/features/editor/export/destination';
import type { ExportFailureCode } from '@/features/editor/export/export.worker';
import { downloadSound } from '@/features/editor/sounds/catalog';
import { storeFile } from '@/features/projects/sample-project';
import { keepScreenOn } from '@/ui/keep-screen-on';
import { buildPart, cutVideo, placeWords, planParts } from './build';
import type { Cut, VideoAsset } from './build';
import { captionLines, correctCaptions } from './corrections';
import { listen, lookForFaces, render, RenderFailure } from './jobs';
import type { Seen } from './faces/camera';
import { headlineOf, planHighlights } from './highlights';
import type { Moment } from './highlights';
import { cutsBySpeech, needsFaces, needsSpeech, versionsOf } from './recipe';
import type { Recipe } from './recipe';
import { findRetakes } from './retakes';
import { slotAt } from './schedule';
import { publish, SocialError } from './social-client';
import type { Channel } from './social-client';

export type Step =
  'importing' | 'downloading' | 'listening' | 'looking' | 'rendering' | 'publishing';

export type Publication = { accountId: string; network: Channel['account']['network'] } & (
  | { status: 'waiting' }
  /** Espera a que la persona lo dé por bueno. */
  | { status: 'review' }
  | { status: 'uploading'; value: number }
  | { status: 'published' | 'processing'; url?: string }
  | { status: 'scheduled'; at: Date; url?: string }
  | { status: 'failed'; code: string }
);

export interface Output {
  id: string;
  name: string;
  document: ProjectDocument;
  file: File;
  /** Lo que se dice, si se ha escuchado. */
  transcript: string;
  /** Lo tiene ya el usuario: se puede cerrar la página sin perderlo. */
  delivered: boolean;
  publications: Publication[];
  /** Se está rehaciendo con los subtítulos corregidos. De 0 a 1. */
  redoing?: number | undefined;
  /** No se ha podido rehacer: sigue el de antes. */
  redoFailed?: boolean;
  /** Su turno en el calendario, contando desde cero. */
  slot: number;
  /** El proyecto, si ya se ha abierto en el editor. */
  projectId?: string | undefined;
}

/** Un momento propuesto, con lo que hace falta para verlo y decidir. */
export interface Proposal extends Moment {
  id: string;
  text: string;
  /** Dónde está en el original, en segundos. */
  source: { from: number; to: number };
}

export type ItemFailure =
  | { kind: 'media'; code: MediaErrorCode; detail: string }
  | { kind: 'export'; code: ExportFailureCode; detail: string };

/** Lo mismo, cuando de la voz dependían también los cortes y no solo los subtítulos. */
type SpeechWarning = 'speech' | 'no-speech-cuts' | 'no-audio-cuts';

export interface Item {
  id: string;
  name: string;
  status: 'waiting' | 'working' | 'choosing' | 'done' | 'failed' | 'canceled';
  step: Step;
  /** De 0 a 1, dentro del paso. */
  value: number;
  /** Parte en curso y cuántas hay, a partir de la primera. */
  part: number;
  parts: number;
  /** El vídeo ha salido, pero algo no se ha podido hacer. */
  warning?:
    'captions' | 'no-speech' | 'no-audio' | SpeechWarning | 'music' | 'faces' | 'facecam' | 'topic';
  failure?: ItemFailure;
  /** Mientras se eligen: los momentos, del que más puntúa al que menos, y su vídeo. */
  proposals?: { file: File; moments: Proposal[]; suggested: number } | undefined;
  outputs: Output[];
}

export interface RunnerState {
  items: readonly Item[];
  running: boolean;
}

export interface Batch {
  files: readonly File[];
  recipe: Recipe;
  channels: readonly Channel[];
  /** No publicar nada hasta que se diga, vídeo a vídeo. */
  review: boolean;
  /** Texto de la publicación, con sus huecos ya puestos. */
  caption: (name: string, part: number | undefined) => string;
  labels: {
    part: (number: number) => string;
    version: (number: number) => string;
    music: string;
  };
}

export interface Runner {
  store: StoreApi<RunnerState>;
  start: (batch: Batch) => Promise<void>;
  cancel: () => void;
  /** Los momentos que se quieren, tras verlos. Sin ninguno, ese vídeo se deja. */
  choose: (itemId: string, proposalIds: readonly string[]) => void;
  /** Publica lo que esperaba el visto bueno, o repite lo que falló. */
  publish: (outputId: string, accountId: string) => Promise<void>;
  correct: (outputId: string, texts: ReadonlyMap<string, string>) => Promise<void>;
  markDelivered: (outputId: string) => void;
  /** Guarda el montaje como proyecto y devuelve su identificador. */
  openProject: (outputId: string) => Promise<string>;
  clear: () => void;
}

const textIn = (words: readonly SpokenWord[], { start, end }: TimeRange) =>
  words
    .filter((word) => {
      const at = word.start * FLICKS_PER_SECOND;
      return at >= start && at < end;
    })
    .map(({ text }) => text)
    .join('')
    .trim();

/** De un tramo del montaje al original. Puede durar más: ahí siguen los silencios quitados. */
function sourceOf({ segments }: Cut, { start, end }: TimeRange) {
  const inside = segments.filter((segment) => segment.end > start && segment.start < end);
  const [first, last] = [inside[0], inside.at(-1)];
  const toSource = (segment: Cut['segments'][number] | undefined, time: number) =>
    segment ? (segment.sourceIn + time - segment.start) / FLICKS_PER_SECOND : 0;
  return {
    from: toSource(first, Math.max(start, first?.start ?? 0)),
    to: toSource(last, Math.min(end, last?.end ?? 0)),
  };
}

const baseName = (name: string) => name.replace(/\.[^.]+$/, '').slice(0, MAX_NAME_LENGTH - 12);

/** Se proponen más de los pedidos, para poder cambiar uno que no guste. */
const PROPOSED = 3;

const isAtRisk = ({ items, running }: RunnerState) =>
  running || items.some(({ outputs }) => outputs.some(({ delivered }) => !delivered));

export function createRunner(): Runner {
  const store = createStore<RunnerState>(() => ({ items: [], running: false }));
  const destinations = new Map<string, Destination>();
  /** Cómo y con qué texto se publica cada vídeo: lo que se eligió al empezar. */
  const plans = new Map<string, { channels: readonly Channel[]; text: string }>();
  const choices = new Map<string, (ids: readonly string[]) => void>();
  let nextSlot = 0;
  let controller: AbortController | undefined;
  /** Los originales no son de ningún proyecto todavía: sin esto, una limpieza los borraría. */
  let releaseMedia: (() => void) | undefined;

  const change = (id: string, changes: Partial<Item>) =>
    store.setState(({ items }) => ({
      items: items.map((item) => (item.id === id ? { ...item, ...changes } : item)),
    }));
  const changeOutput = (id: string, changes: (output: Output) => Partial<Output>) =>
    store.setState(({ items }) => ({
      items: items.map((item) =>
        item.outputs.some((output) => output.id === id)
          ? {
              ...item,
              outputs: item.outputs.map((output) =>
                output.id === id ? { ...output, ...changes(output) } : output,
              ),
            }
          : item,
      ),
    }));
  const findOutput = (id: string) =>
    store
      .getState()
      .items.flatMap(({ outputs }) => outputs)
      .find((output) => output.id === id);

  const send = async (outputId: string, channel: Channel, text: string, signal: AbortSignal) => {
    const { id: accountId, network } = channel.account;
    const report = (publication: Publication) =>
      changeOutput(outputId, ({ publications }) => ({
        publications: publications.map((other) =>
          other.accountId === accountId ? publication : other,
        ),
      }));
    const output = findOutput(outputId);
    if (!output) return;
    const base = { accountId, network };
    const at = channel.schedule && slotAt(channel.schedule, output.slot);
    try {
      report({ ...base, status: 'uploading', value: 0 });
      const result = await publish(
        channel,
        output.file,
        text,
        at,
        (value) => report({ ...base, status: 'uploading', value }),
        signal,
      );
      report(
        result.status === 'rejected'
          ? { ...base, status: 'failed', code: 'social_rejected' }
          : at
            ? {
                ...base,
                status: 'scheduled',
                at,
                ...('url' in result && result.url && { url: result.url }),
              }
            : { ...base, ...result },
      );
      if (result.status === 'published') changeOutput(outputId, () => ({ delivered: true }));
    } catch (error) {
      const code = error instanceof SocialError ? error.code : 'unavailable';
      report({ ...base, status: 'failed', code: signal.aborted ? 'canceled' : code });
      signal.throwIfAborted();
    }
  };

  /** Lo que se dice, en tiempos del original. */
  const hear = async (
    asset: VideoAsset,
    item: string,
    { recipe }: Batch,
    signal: AbortSignal,
  ): Promise<SpokenWord[]> => {
    if (!needsSpeech(recipe)) return [];
    const cuts = cutsBySpeech(recipe);
    if (!asset.audio) {
      change(item, { warning: cuts ? 'no-audio-cuts' : 'no-audio' });
      return [];
    }
    const whole = cutVideo(asset, undefined, false);
    const plain = buildPart(whole, {
      recipe: { ...recipe, captions: 'none', fit: 'cover', title: '', handle: '' },
      range: { start: 0, end: whole.duration },
      ...{ words: [], music: undefined, label: undefined, name: 'voz' },
    });
    change(item, { step: 'listening', value: 0 });
    try {
      const words = await listen(plain, recipe, (progress) => change(item, progress), signal);
      if (words.length === 0) {
        change(item, { warning: cuts ? 'no-speech-cuts' : 'no-speech' });
      }
      return words;
    } catch (error) {
      signal.throwIfAborted();
      // Mejor un vídeo sin subtítulos, o sin esos cortes, que ninguno.
      console.error(error);
      change(item, { warning: cuts ? 'speech' : 'captions' });
      return [];
    }
  };

  /** Dónde están las caras en una parte. Sin ellas el vídeo sale igual, centrado. */
  const look = async (
    { asset, segments }: Cut,
    item: string,
    fit: Recipe['fit'],
    range: TimeRange,
    signal: AbortSignal,
  ): Promise<Seen | undefined> => {
    const seconds = (time: number) => time / FLICKS_PER_SECOND;
    const ranges = segments
      .filter(({ start, end }) => end > range.start && start < range.end)
      .map(({ start, end, sourceIn }) => ({
        from: seconds(sourceIn + Math.max(start, range.start) - start),
        to: seconds(sourceIn + Math.min(end, range.end) - start),
      }));
    const { width, height } = asset;
    try {
      const seen = await lookForFaces(
        { assetId: asset.id, ranges, size: { width, height }, facecam: fit === 'facecam' },
        (value) => change(item, { value }),
        signal,
      );
      if (seen.samples.every(({ faces }) => faces.length === 0)) change(item, { warning: 'faces' });
      else if (fit === 'facecam' && !seen.facecam) change(item, { warning: 'facecam' });
      return seen;
    } catch (error) {
      signal.throwIfAborted();
      console.error(error);
      change(item, { warning: 'faces' });
      return undefined;
    }
  };

  const review = (
    item: string,
    file: File,
    { cut, words, moments }: { cut: Cut; words: readonly SpokenWord[]; moments: Moment[] },
    suggested: number,
    signal: AbortSignal,
  ): Promise<Moment[]> =>
    new Promise((resolve, reject) => {
      const proposals = moments
        .map((moment) => ({
          ...{ ...moment, id: crypto.randomUUID(), text: textIn(words, moment) },
          source: sourceOf(cut, moment),
        }))
        .sort((a, b) => b.score - a.score);
      signal.addEventListener(
        'abort',
        () => {
          choices.delete(item);
          change(item, { proposals: undefined });
          reject(signal.reason as Error);
        },
        { once: true },
      );
      choices.set(item, (ids) => {
        choices.delete(item);
        change(item, { status: 'working', proposals: undefined });
        resolve(proposals.filter(({ id }) => ids.includes(id)).sort((a, b) => a.start - b.start));
      });
      change(item, { status: 'choosing', proposals: { file, moments: proposals, suggested } });
    });

  const process = async (
    { id, name }: Item,
    file: File,
    batch: Batch,
    music: Asset | undefined,
    signal: AbortSignal,
  ) => {
    const { recipe, labels, channels, caption, review: approve } = batch;
    change(id, { status: 'working' });
    const asset = await storeFile(file, mediaStore, (value) => change(id, { value }), signal);
    if (asset.kind !== 'video') throw new MediaError('unsupported-file');
    const peaks = asset.audio ? (await mediaStore.get(asset.id))?.peaks : undefined;
    const levels = peaks ? { peaks, perSecond: PEAKS_PER_SECOND } : undefined;
    const heard = await hear(asset, id, batch, signal);
    const retakes = recipe.retakes ? findRetakes(heard) : [];
    const cut = cutVideo(asset, levels, recipe.silences, retakes);
    const words = placeWords(cut, heard);
    const seconds = recipe.split === 'none' ? undefined : Number(recipe.split);
    const { best, language } = recipe;
    const wanted = Number(best);
    const found =
      seconds === undefined || best === 'all'
        ? undefined
        : planHighlights(cut, words, {
            ...{ seconds, language, levels, about: recipe.about, lead: Number(recipe.lead) },
            amount: recipe.pick ? wanted + PROPOSED : wanted,
          });
    if (recipe.about.trim() !== '' && found?.every(({ reasons }) => !reasons.includes('topic'))) {
      change(id, { warning: 'topic' });
    }
    const moments =
      found && recipe.pick
        ? await review(id, file, { cut, words, moments: found }, wanted, signal)
        : found;
    const parts = moments ?? planParts(cut, seconds, words);
    const versions = versionsOf(recipe);
    change(id, { parts: parts.length * versions.length });
    const title = baseName(name);
    for (const [index, range] of parts.entries()) {
      const number = parts.length > 1 ? index + 1 : undefined;
      const label = number === undefined ? undefined : labels.part(number);
      const transcript = textIn(words, range);
      const headline = moments && recipe.headlines ? headlineOf(transcript) : '';
      const turn = index * versions.length + 1;
      let faces: Seen | undefined;
      if (needsFaces(recipe.fit)) {
        change(id, { step: 'looking', value: 0, part: turn });
        faces = await look(cut, id, recipe.fit, range, signal);
      }
      for (const [version, style] of versions.entries()) {
        change(id, { step: 'rendering', value: 0, part: turn + version });
        const outputName = [title, label, version > 0 && labels.version(version + 1)]
          .filter(Boolean)
          .join(' · ');
        const document = buildPart(cut, {
          recipe: { ...style, title: recipe.title.trim() || headline },
          ...{ range, words, music, faces, name: outputName },
          // Los momentos se entienden solos: «Parte 2» haría buscar una primera que no existe.
          label: moments ? undefined : label,
        });
        const rendered = await render(document, (value) => change(id, { value }), signal);
        // Publicar solo de la misma cuenta varias versiones de lo mismo parecería spam: esas se deciden a mano.
        const wait = approve || version > 0;
        const output: Output = {
          id: crypto.randomUUID(),
          ...{ name: outputName, document, file: rendered.file, delivered: false },
          ...{ slot: nextSlot++, transcript },
          publications: channels.map(({ account }) => ({
            ...{ accountId: account.id, network: account.network },
            status: wait ? 'review' : 'waiting',
          })),
        };
        plans.set(output.id, { channels, text: caption(title, moments ? undefined : number) });
        destinations.set(output.id, rendered.destination);
        store.setState(({ items }) => ({
          items: items.map((item) =>
            item.id === id ? { ...item, outputs: [...item.outputs, output] } : item,
          ),
        }));
        if (wait || channels.length === 0) continue;
        change(id, { step: 'publishing', value: 0 });
        for (const channel of channels) {
          await send(output.id, channel, plans.get(output.id)?.text ?? '', signal);
        }
      }
    }
    change(id, { status: 'done' });
  };

  const explain = (error: unknown): ItemFailure => {
    if (error instanceof MediaError) {
      return { kind: 'media', code: error.code, detail: error.detail };
    }
    if (error instanceof RenderFailure) {
      return { kind: 'export', code: error.code, detail: error.detail };
    }
    console.error(error);
    return { kind: 'export', code: 'failed', detail: '' };
  };

  if (typeof window !== 'undefined') {
    window.addEventListener('beforeunload', (event) => {
      if (isAtRisk(store.getState())) event.preventDefault();
    });
  }

  return {
    store,
    async start(batch) {
      if (store.getState().running || batch.files.length === 0) return;
      const { signal } = (controller = new AbortController());
      nextSlot = 0;
      const jobs = batch.files.map((file) => ({
        file,
        item: {
          ...{ id: crypto.randomUUID(), name: file.name, status: 'waiting', step: 'importing' },
          ...{ value: 0, part: 1, parts: 1, outputs: [] },
        } satisfies Item as Item,
      }));
      store.setState(({ items }) => ({
        items: [...jobs.map(({ item }) => item), ...items],
        running: true,
      }));
      releaseMedia ??= holdEditingLock();
      const releaseScreen = keepScreenOn();
      try {
        void removeStaleExports();
        const { music: id } = batch.recipe;
        let music: Asset | undefined;
        if (id !== 'none') {
          music = await downloadSound(id, batch.labels.music)
            .then((file) => storeFile(file, mediaStore))
            .catch((error: unknown) => {
              console.error(error);
              for (const { item } of jobs) change(item.id, { warning: 'music' });
              return undefined;
            });
        }
        // De uno en uno: en paralelo compiten por el mismo codificador y un teléfono se queda sin memoria.
        for (const { item, file } of jobs) {
          if (signal.aborted) break;
          try {
            await process(item, file, batch, music, signal);
          } catch (error) {
            if (signal.aborted) break;
            change(item.id, { status: 'failed', failure: explain(error) });
          }
        }
      } finally {
        releaseScreen();
        store.setState(({ items }) => ({
          running: false,
          items: items.map((item) =>
            item.status === 'waiting' || item.status === 'working' || item.status === 'choosing'
              ? { ...item, status: 'canceled' }
              : item,
          ),
        }));
      }
    },
    cancel: () => controller?.abort(new DOMException('Cancelado', 'AbortError')),
    choose: (itemId, proposalIds) => choices.get(itemId)?.(proposalIds),
    async publish(outputId, accountId) {
      const plan = plans.get(outputId);
      const channel = plan?.channels.find(({ account }) => account.id === accountId);
      if (plan && channel) await send(outputId, channel, plan.text, new AbortController().signal);
    },
    async correct(outputId, texts) {
      const output = findOutput(outputId);
      // Dos exportaciones a la vez dejarían a un teléfono sin memoria.
      if (!output || store.getState().running) return;
      const document = correctCaptions(output.document, texts);
      const { signal } = (controller = new AbortController());
      store.setState({ running: true });
      changeOutput(outputId, () => ({ redoing: 0, redoFailed: false }));
      const releaseScreen = keepScreenOn();
      try {
        const rendered = await render(
          document,
          (redoing) => changeOutput(outputId, () => ({ redoing })),
          signal,
        );
        const previous = destinations.get(outputId);
        destinations.set(outputId, rendered.destination);
        changeOutput(outputId, () => ({
          ...{ file: rendered.file, delivered: false, projectId: undefined },
          // Si ya se había abierto en el editor, ese proyecto se queda como estaba y el próximo será otro.
          document: { ...document, id: crypto.randomUUID() },
          transcript: captionLines(document)
            .map(({ text }) => text)
            .join(' '),
        }));
        // Si ya se había abierto en el editor, ese proyecto se queda como estaba y el próximo será otro.
        void previous?.discard();
      } catch (error) {
        if (!signal.aborted) {
          console.error(error);
          changeOutput(outputId, () => ({ redoFailed: true }));
        }
      } finally {
        releaseScreen();
        changeOutput(outputId, () => ({ redoing: undefined }));
        store.setState({ running: false });
      }
    },
    markDelivered: (outputId) => changeOutput(outputId, () => ({ delivered: true })),
    async openProject(outputId) {
      const output = findOutput(outputId);
      if (!output) throw new Error('Ese vídeo ya no está');
      if (output.projectId !== undefined) return output.projectId;
      await projectRepository.create(output.document);
      changeOutput(outputId, () => ({ projectId: output.document.id }));
      return output.document.id;
    },
    clear() {
      if (store.getState().running) return;
      for (const destination of destinations.values()) void destination.discard();
      destinations.clear();
      plans.clear();
      store.setState({ items: [] });
      releaseMedia?.();
      releaseMedia = undefined;
    },
  };
}

let shared: Runner | undefined;

/** Una para toda la aplicación: al ir al editor y volver, lo que estaba en marcha sigue ahí. */
export const automationRunner = () => (shared ??= createRunner());
