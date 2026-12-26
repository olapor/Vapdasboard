import { evaluate, findClip, flicksToSeconds, frameDuration, speedAt } from '@framecut/core';
import type { ClipLayer, FrameGraph, FrameLayer, ProjectDocument } from '@framecut/core';
import type { VideoSample } from 'mediabunny';
import { ExactFrames } from '../frames/exact-frames';
import { FrameStream } from '../frames/frame-stream';
import { asSourceError, createMediaLibrary } from '../frames/media-library';
import type { LoadMedia, SourceProblem } from '../frames/media-library';
import { createStillImages } from '../frames/still-images';
import { createVideoImages } from '../frames/video-images';
import { openVideo } from '../frames/video-source';
import type { FrameReader } from '../frames/video-source';
import { createCompositor, timeSeed } from './compositor';
import type { CompositorOptions, LayerImage } from './compositor';

/** Antelación con la que se abre el siguiente clip durante la reproducción, en flicks: un segundo. */
const LOOKAHEAD = 705_600_000;
/**
 * Si la decodificación va por detrás, dibujar le quita tiempo y la retrasa más. Se le deja alcanzar
 * al sonido, pero sin congelar la imagen más de estos milisegundos.
 */
const MAX_FREEZE = 120;

export interface SceneRendererOptions extends CompositorOptions {
  canvas: OffscreenCanvas | HTMLCanvasElement;
  load: LoadMedia;
  /** Las imágenes mayores se reducen al abrirlas. */
  maxImageSide?: number;
}

export interface SceneRenderer {
  resize: (width: number, height: number) => void;
  /**
   * Dibuja el instante exacto, en cualquier orden. Devuelve los archivos que no se han podido leer:
   * sus capas quedan fuera de la imagen.
   */
  render: (document: ProjectDocument, time: number) => Promise<SourceProblem[]>;
  /**
   * Igual de exacto, pero para tiempos crecientes: decodifica cada fotograma una sola vez. Es el modo
   * de exportar. Se puede llamar antes a `stop` para empezar en otro punto.
   */
  renderNext: (document: ProjectDocument, time: number) => Promise<SourceProblem[]>;
  /**
   * Como `renderNext`, pero no dibuja si la imagen sería idéntica a la de su llamada anterior: `drawn`
   * lo dice, y entonces el lienzo no tiene nada que leer.
   */
  renderChange: (
    document: ProjectDocument,
    time: number,
  ) => Promise<{ drawn: boolean; problems: SourceProblem[] }>;
  /** Abre los clips y reúne fotogramas para empezar a reproducir en `time`. */
  prepare: (document: ProjectDocument, time: number) => Promise<void>;
  /**
   * Dibuja sin esperar a decodificar, con el mejor fotograma que haya de cada clip. Si alguno no tiene todavía
   * ninguno, conserva la imagen anterior y devuelve `drawn: false`.
   */
  renderLive: (
    document: ProjectDocument,
    time: number,
  ) => Promise<{ drawn: boolean; problems: SourceProblem[] }>;
  /** Cierra las lecturas de la reproducción. */
  stop: () => void;
  dispose: () => void;
}

type Stream = FrameStream<VideoSample>;

interface ActiveStream {
  assetId: string;
  stream: Stream;
  /** Último instante de la timeline en el que se sabe que hace falta. */
  neededUntil: number;
}

/** Une documento, medios y compositor. Funciona en un Worker o en la página. */
export function createSceneRenderer({
  canvas,
  load,
  maxImageSide = 4096,
  ...callbacks
}: SceneRendererOptions): SceneRenderer {
  /** Lo último que dibujó `renderChange`. */
  let previous: string | undefined;
  const compositor = createCompositor(canvas, {
    ...callbacks,
    onRestored: () => {
      previous = undefined;
      callbacks.onRestored?.();
    },
  });
  const videoImage = createVideoImages(compositor.software);
  const library = createMediaLibrary(load);
  const stills = createStillImages(library, maxImageSide);
  const open = (assetId: string): Promise<FrameReader<VideoSample>> => openVideo(library, assetId);
  const exact = new ExactFrames(open);
  const streams = new Map<string, ActiveStream>();
  /** Imágenes que han fallado durante la reproducción: no se reintentan en cada fotograma. */
  const failedStills = new Map<string, SourceProblem>();
  let probed = 0;
  /** Lo que hay en el lienzo tras `renderLive`, para no volver a dibujar lo mismo. */
  let drawnAt = 0;
  let shown: { document: ProjectDocument; key: string } | undefined;

  const stream = (planned: PlannedVideo, neededUntil: number): Stream => {
    const { clipId, assetId, time, step } = planned;
    let active = streams.get(clipId);
    if (!active || active.assetId !== assetId || !active.stream.reaches(time, step)) {
      active?.stream.close();
      active = { assetId, stream: new FrameStream(open(assetId), time, step), neededUntil };
      streams.set(clipId, active);
    }
    active.neededUntil = Math.max(active.neededUntil, neededUntil);
    return active.stream;
  };

  const stop = () => {
    for (const { assetId, stream: active } of streams.values()) {
      // Al pausar, el fotograma en pantalla ya está decodificado: se evita pedirlo otra vez.
      const current = active.current;
      if (current) exact.keep(assetId, current);
      active.close();
    }
    streams.clear();
    failedStills.clear();
    stills.release();
  };

  const closeUnused = (document: ProjectDocument, time: number) => {
    stills.release(time);
    const visible = new Set(plannedVideos(document, time).map((video) => video.clipId));
    for (const [clipId, active] of streams) {
      if (visible.has(clipId) || active.neededUntil >= time) continue;
      active.stream.close();
      streams.delete(clipId);
    }
  };

  /** Empieza a leer lo que entrará en pantalla dentro de poco. */
  const lookAhead = (document: ProjectDocument, time: number) => {
    const gap = Math.max(0, time - probed);
    probed = time;
    for (const video of plannedVideos(document, time)) {
      const active = streams.get(video.clipId);
      if (active) {
        active.neededUntil = Math.max(active.neededUntil, time);
        continue;
      }
      // El clip pudo empezar entre esta comprobación y la anterior.
      const missed = (gap / frameDuration(document.settings.frameRate)) * video.step;
      stream({ ...video, time: Math.max(0, video.time - missed) }, time);
    }
    for (const layer of mediaLayers(evaluate(document, time))) {
      if (layer.source.kind !== 'image') continue;
      stills.need(layer.source.assetId, time);
      void stills.get(layer.source.assetId).catch(() => undefined);
    }
  };

  /** Reúne todas las imágenes, dibuja y las libera. */
  const renderWhenReady = async (
    document: ProjectDocument,
    time: number,
    videoFrame: (video: PlannedVideo) => Promise<{ frame: VideoSample; owned: boolean }>,
    skipSame = false,
  ): Promise<{ drawn: boolean; problems: SourceProblem[] }> => {
    shown = undefined;
    const graph = evaluate(document, time);
    const videos = new Map(plannedVideos(document, time).map((video) => [video.clipId, video]));
    const images = new Map<string, LayerImage>();
    const frames: DecodedVideo[] = [];
    const problems: SourceProblem[] = [];
    const owned: VideoSample[] = [];
    // Antes de cargar ninguna: si no, la última en llegar podría liberar a la primera.
    for (const { source } of mediaLayers(graph)) {
      if (source.kind === 'image') stills.need(source.assetId, time);
    }
    await Promise.all(
      mediaLayers(graph).map(async ({ clipId, source }) => {
        try {
          if (source.kind === 'image') {
            images.set(clipId, stillImage(source.assetId, await stills.get(source.assetId)));
            return;
          }
          const video = videos.get(clipId);
          if (!video) return;
          const result = await videoFrame(video);
          if (result.owned) owned.push(result.frame);
          frames.push({ clipId, assetId: video.assetId, frame: result.frame });
        } catch (error) {
          const { problem, cause } = asSourceError(source.assetId, error);
          if (cause !== undefined) console.error(cause);
          problems.push(problem);
        }
      }),
    );
    try {
      const key = skipSame ? pictureKey(graph, time, frames) : undefined;
      if (key !== undefined && key === previous) return { drawn: false, problems };
      previous = undefined;
      await draw(graph, time, images, frames);
      previous = key;
    } finally {
      for (const frame of owned) frame.close();
    }
    return { drawn: true, problems };
  };

  /** Sin paso no se descarta ningún fotograma: aquí manda la exactitud, no la memoria. */
  const nextFrame = (time: number) => async (video: PlannedVideo) => {
    const frame = await stream({ ...video, step: 0 }, time).at(video.time);
    if (!frame) throw new Error('El vídeo no tiene fotogramas');
    return { frame, owned: false };
  };

  /** Prepara los fotogramas que se van a ver y compone. */
  const draw = async (
    graph: FrameGraph,
    time: number,
    images: Map<string, LayerImage>,
    frames: readonly DecodedVideo[],
  ) => {
    await Promise.all(
      frames.map(async ({ clipId, assetId, frame }) => {
        images.set(clipId, await videoImage(clipId, assetId, frame));
      }),
    );
    compositor.render(graph, (layer) => images.get(layer.clipId), time);
  };

  return {
    resize(width, height) {
      if (canvas.width === width && canvas.height === height) return;
      shown = undefined;
      previous = undefined;
      compositor.resize(width, height);
    },

    async render(document, time) {
      stills.release();
      const { problems } = await renderWhenReady(document, time, async (video) => ({
        frame: await exact.get(video.assetId, video.time),
        owned: true,
      }));
      return problems;
    },

    async renderNext(document, time) {
      closeUnused(document, time);
      return (await renderWhenReady(document, time, nextFrame(time))).problems;
    },

    renderChange(document, time) {
      closeUnused(document, time);
      return renderWhenReady(document, time, nextFrame(time), true);
    },

    async prepare(document, time) {
      stop();
      probed = time;
      const frame = frameDuration(document.settings.frameRate);
      const starting = plannedVideos(document, time).map((video) => stream(video, time).primed());
      // Los clips cortos también tienen que estar abiertos antes de llegar a ellos.
      for (let ahead = time; ahead <= time + LOOKAHEAD; ahead += frame) lookAhead(document, ahead);
      const images = mediaLayers(evaluate(document, time)).flatMap(({ source }) =>
        source.kind === 'image' ? [stills.get(source.assetId)] : [],
      );
      await Promise.allSettled([...starting, ...images]);
    },

    async renderLive(document, time) {
      closeUnused(document, time);
      const graph = evaluate(document, time);
      const images = new Map<string, LayerImage>();
      const frames: DecodedVideo[] = [];
      let current = true;
      const problems: SourceProblem[] = [];
      let drawn = true;
      for (const video of plannedVideos(document, time)) {
        const active = stream(video, time);
        const frame = active.peek(video.time);
        if (active.error !== undefined) {
          problems.push(asSourceError(video.assetId, active.error).problem);
        } else if (frame) {
          // Una copia: la lectura puede soltar el suyo mientras se prepara.
          frames.push({ clipId: video.clipId, assetId: video.assetId, frame: frame.clone() });
          current &&= active.isCurrent(video.time);
        } else {
          drawn = false;
        }
      }
      for (const { clipId, source } of mediaLayers(graph)) {
        if (source.kind !== 'image') continue;
        const { assetId } = source;
        stills.need(assetId, time);
        const bitmap = stills.peek(assetId);
        const failed = failedStills.get(assetId);
        if (bitmap) {
          images.set(clipId, stillImage(assetId, bitmap));
        } else if (failed) {
          problems.push(failed);
        } else {
          drawn = false;
          stills.get(assetId).catch((error: unknown) => {
            failedStills.set(assetId, asSourceError(assetId, error).problem);
          });
        }
      }
      lookAhead(document, time + LOOKAHEAD);
      try {
        const versions = frames.map(({ assetId, frame }) => `${assetId}@${frame.timestamp}`);
        const key = [time, ...versions, ...images.keys()].join();
        const now = performance.now();
        if (!current && now - drawnAt < MAX_FREEZE) {
          drawn = false;
        } else if (drawn && (shown?.document !== document || shown.key !== key)) {
          await draw(graph, time, images, frames);
          shown = { document, key };
          drawnAt = now;
        }
      } finally {
        for (const { frame } of frames) frame.close();
      }
      return { drawn, problems };
    },

    stop,
    dispose() {
      stop();
      exact.clear();
      stills.dispose();
      library.dispose();
      compositor.dispose();
    },
  };
}

interface DecodedVideo {
  clipId: string;
  assetId: string;
  frame: VideoSample;
}

/** Identifica la imagen: dos iguales dan exactamente los mismos píxeles. */
function pictureKey(graph: FrameGraph, time: number, frames: readonly DecodedVideo[]): string {
  const layers = graph.layers.flatMap((layer) =>
    layer.kind === 'clip' ? [layer] : [layer.from, layer.to],
  );
  return JSON.stringify([
    // El instante del original no basta para distinguirlas: varios caen en el mismo fotograma.
    { ...graph, layers: graph.layers.map(withoutTime) },
    frames.map(({ clipId, frame }) => `${clipId}@${frame.timestamp}`).sort(),
    layers.map((layer) => timeSeed(layer, time)),
  ]);
}

const withoutTime = (layer: FrameLayer): FrameLayer =>
  layer.kind === 'transition'
    ? { ...layer, from: stilled(layer.from), to: stilled(layer.to) }
    : stilled(layer);

const stilled = (layer: ClipLayer): ClipLayer =>
  layer.source.kind === 'video' ? { ...layer, source: { ...layer.source, time: 0 } } : layer;

type MediaLayer = ClipLayer & { source: Exclude<ClipLayer['source'], { kind: 'text' }> };

function mediaLayers(graph: FrameGraph): MediaLayer[] {
  return graph.layers
    .flatMap((layer) => (layer.kind === 'clip' ? [layer] : [layer.from, layer.to]))
    .filter((layer): layer is MediaLayer => layer.source.kind !== 'text');
}

/** Vídeo que hace falta en un instante, con su avance por fotograma del proyecto. En segundos. */
interface PlannedVideo {
  clipId: string;
  assetId: string;
  time: number;
  step: number;
}

function plannedVideos(document: ProjectDocument, time: number): PlannedVideo[] {
  const frame = flicksToSeconds(frameDuration(document.settings.frameRate));
  return mediaLayers(evaluate(document, time)).flatMap(({ clipId, source }) => {
    if (source.kind !== 'video') return [];
    // La velocidad del clip y no la diferencia entre dos fotogramas: en una transición, la imagen
    // puede quedarse congelada mientras no hay material, y no por eso hay que releer nada.
    const clip = findClip(document, clipId)?.clip;
    const step = clip?.kind === 'media' ? speedAt(clip, time) * frame : 0;
    return [{ clipId, assetId: source.assetId, time: flicksToSeconds(source.time), step }];
  });
}

function stillImage(assetId: string, bitmap: ImageBitmap): LayerImage {
  const { width, height } = bitmap;
  return {
    slot: `image:${assetId}`,
    version: `${assetId}@${width}x${height}`,
    width,
    height,
    rotation: 0,
    flip: false,
    straightAlpha: false,
    withSource: (use) => use(bitmap),
  };
}
