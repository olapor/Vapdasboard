import { createAudioMixer, createCompositor, createSceneRenderer } from '@framecut/engine';
import type { LayerImage } from '@framecut/engine';
import type { AudioSegment, ClipLayer, FrameGraph, ProjectDocument } from '@framecut/core';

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
  let binary = '';
  for (let i = 0; i < data.length; i += 8192) {
    binary += String.fromCharCode(...data.subarray(i, i + 8192));
  }
  return { width, height, base64: btoa(binary) };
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

const harness = { compose, composeAcrossLoss, renderTimes, mix };
export type Harness = typeof harness;

declare global {
  interface Window {
    harness: Harness;
  }
}
window.harness = harness;
