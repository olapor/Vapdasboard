import {
  createAudioMixer,
  createCompositor,
  createSceneRenderer,
  ExportError,
  exportMp4,
} from '@framecut/engine';
import type { LayerImage, StreamTargetChunk } from '@framecut/engine';
import type {
  AudioSegment,
  ClipLayer,
  ExportSettings,
  FrameGraph,
  ProjectDocument,
} from '@framecut/core';

/**
 * Banco de pruebas del motor. Se compila aparte y se inyecta en una página vacía: no forma parte de
 * la aplicación.
 */
export interface TestImage {
  width: number;
  height: number;
  /** RGBA sin premultiplicar, o un color para toda la imagen. */
  pixels: number[] | [number, number, number, number];
  rotation?: 0 | 90 | 180 | 270;
}

/** Imagen con los bytes RGBA en base64: como lista de números, pasarla a la prueba tarda segundos. */
export interface Picture {
  width: number;
  height: number;
  base64: string;
}

export interface ComposeInput {
  graph: FrameGraph;
  images: Record<string, TestImage>;
  width: number;
  height: number;
  time?: number;
}

function readBack(canvas: OffscreenCanvas): Picture {
  const { width, height } = canvas;
  const copy = new OffscreenCanvas(width, height).getContext('2d');
  if (!copy) throw new Error('Sin 2D');
  copy.drawImage(canvas, 0, 0);
  const { data } = copy.getImageData(0, 0, width, height);
  return { width, height, base64: toBase64(data) };
}

function toBase64(data: Uint8Array | Uint8ClampedArray): string {
  let binary = '';
  for (let i = 0; i < data.length; i += 8192) {
    binary += String.fromCharCode(...data.subarray(i, i + 8192));
  }
  return btoa(binary);
}

async function bitmap({ width, height, pixels }: TestImage): Promise<ImageBitmap> {
  const data = new Uint8ClampedArray(width * height * 4);
  for (let i = 0; i < data.length; i++) data[i] = pixels[i % pixels.length] ?? 0;
  return createImageBitmap(new ImageData(data, width, height), {
    premultiplyAlpha: 'premultiply',
  });
}

function toLayerImage(slot: string, source: ImageBitmap, image: TestImage): LayerImage {
  const rotation = image.rotation ?? 0;
  const turned = rotation % 180 !== 0;
  return {
    slot,
    version: slot,
    width: turned ? image.height : image.width,
    height: turned ? image.width : image.height,
    rotation,
    flip: false,
    straightAlpha: false,
    withSource: (upload) => upload(source),
  };
}

async function resolver(images: Record<string, TestImage>) {
  const ready = new Map<string, LayerImage>();
  for (const [id, image] of Object.entries(images)) {
    ready.set(id, toLayerImage(id, await bitmap(image), image));
  }
  return ({ source }: ClipLayer) =>
    source.kind === 'text' ? undefined : ready.get(source.assetId);
}

async function compose({ graph, images, width, height, time = 0 }: ComposeInput) {
  const canvas = new OffscreenCanvas(width, height);
  const compositor = createCompositor(canvas);
  compositor.render(graph, await resolver(images), time);
  const picture = readBack(canvas);
  compositor.dispose();
  return picture;
}

/** Pierde y recupera el contexto entre dos dibujos. */
async function composeAcrossLoss({ graph, images, width, height }: ComposeInput) {
  const canvas = new OffscreenCanvas(width, height);
  const events: string[] = [];
  let restored = () => undefined as void;
  const back = new Promise<void>((resolve) => {
    restored = resolve;
  });
  const compositor = createCompositor(canvas, {
    onLost: () => events.push('perdido'),
    onRestored: () => {
      events.push('recuperado');
      restored();
    },
  });
  const resolve = await resolver(images);
  compositor.render(graph, resolve, 0);
  const extension = canvas.getContext('webgl2')?.getExtension('WEBGL_lose_context');
  extension?.loseContext();
  try {
    compositor.render(graph, resolve, 0);
  } catch (error) {
    events.push(error instanceof Error ? error.message : 'desconocido');
  }
  await new Promise((done) => setTimeout(done, 50));
  extension?.restoreContext();
  await back;
  compositor.render(graph, resolve, 0);
  return { events, picture: readBack(canvas) };
}

const load = async (assetId: string) => {
  const response = await fetch(`/archivos/${assetId}`);
  return response.ok ? response.blob() : undefined;
};

/** Dibuja varios instantes seguidos, como la exportación o como la búsqueda. */
async function renderTimes(
  document: ProjectDocument,
  times: number[],
  { width, height, mode }: { width: number; height: number; mode: 'render' | 'renderNext' },
) {
  const canvas = new OffscreenCanvas(width, height);
  const renderer = createSceneRenderer({ canvas, load });
  const pictures: Picture[] = [];
  const problems = [];
  for (const time of times) {
    problems.push(...(await renderer[mode](document, time)));
    pictures.push(readBack(canvas));
  }
  renderer.dispose();
  return { pictures, problems };
}

async function mix(
  segments: AudioSegment[],
  { sampleRate, start = 0, count }: { sampleRate: number; start?: number; count: number },
  blockSize = count,
) {
  const mixer = createAudioMixer(load);
  const left: number[][] = [];
  const right: number[][] = [];
  const problems = [];
  for (let at = start; at < start + count; at += blockSize) {
    const size = Math.min(blockSize, start + count - at);
    const block = await mixer.mix(segments, sampleRate, at, size);
    left.push([...block.left]);
    right.push([...block.right]);
    problems.push(...block.problems);
  }
  mixer.dispose();
  return { left: left.flat(), right: right.flat(), problems };
}

export interface ExportFaults {
  /** Pierde el contexto gráfico al llegar a este fotograma. */
  loseContextAt?: number;
  /** Y lo devuelve al cabo de estos milisegundos. */
  restoreAfter?: number;
  /** El destino se queda sin espacio al pasar de estos bytes. */
  diskBytes?: number;
}

/** Exporta en memoria. Devuelve el archivo, o el código del error y cómo ha quedado el destino. */
async function exportVideo(
  document: ProjectDocument,
  settings: ExportSettings,
  { loseContextAt, restoreAfter, diskBytes = Infinity }: ExportFaults = {},
) {
  let file = new Uint8Array(0);
  let state = 'abierto';
  const writable = new WritableStream<StreamTargetChunk>({
    write({ data, position }) {
      const end = position + data.byteLength;
      if (end > diskBytes) throw new DOMException('', 'QuotaExceededError');
      if (end > file.length) {
        const grown = new Uint8Array(end);
        grown.set(file);
        file = grown;
      }
      file.set(data, position);
    },
    close: () => void (state = 'cerrado'),
    abort: () => void (state = 'abortado'),
  });
  let context: WebGL2RenderingContext | undefined;
  const { getContext } = OffscreenCanvas.prototype;
  OffscreenCanvas.prototype.getContext = function (this: OffscreenCanvas, ...args: unknown[]) {
    const result: unknown = Reflect.apply(getContext, this, args);
    if (result instanceof WebGL2RenderingContext) context = result;
    return result;
  } as typeof getContext;
  let reported = 0;
  try {
    await exportMp4({
      document,
      settings,
      load,
      writable,
      onProgress(frames) {
        reported++;
        if (frames !== loseContextAt) return;
        const extension = context?.getExtension('WEBGL_lose_context');
        extension?.loseContext();
        if (restoreAfter !== undefined) {
          setTimeout(() => extension?.restoreContext(), restoreAfter);
        }
      },
    });
    return { state, reported, base64: toBase64(file) };
  } catch (error) {
    if (!(error instanceof ExportError)) throw error;
    return { state, reported, code: error.code, detail: error.detail };
  } finally {
    OffscreenCanvas.prototype.getContext = getContext;
  }
}

const harness = { compose, composeAcrossLoss, renderTimes, mix, exportVideo };
export type Harness = typeof harness;

declare global {
  interface Window {
    harness: Harness;
  }
}
window.harness = harness;
