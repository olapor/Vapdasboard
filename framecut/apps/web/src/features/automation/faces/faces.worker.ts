import { env, InferenceSession, Tensor } from 'onnxruntime-web/wasm';
import { sampleFrames } from '@framecut/engine';
import { mediaStore } from '@/data';
import { loadOnce, RUNTIME } from '@/features/editor/captions/onnx-runtime';
import { findFacecam } from './camera';
import type { FaceSample, SeenFace, Seen } from './camera';
import { createEdgeMap } from './frame-edges';
import type { EdgeMap } from './frame-edges';
import { decodeFaces, INPUT_SIDE, toInput } from './yunet';
import type { Point, RawFace } from './yunet';

export interface FacesRequest {
  assetId: string;
  /** Tramos del original en los que mirar, en segundos y en orden. */
  ranges: { from: number; to: number }[];
  /** Ancho y alto con los que se ve el vídeo. */
  size: { width: number; height: number };
  /** Buscar además el recuadro de la cámara de quien juega. */
  facecam: boolean;
}

export type FacesResponse =
  | { type: 'progress'; value: number }
  | { type: 'done'; seen: Seen }
  | { type: 'failed'; detail: string };

/** Cuatro miradas por segundo: bastan para seguir a alguien y para notar si mueve la boca. */
const STEP = 0.25;
/** Diferencia media entre dos miradas a partir de la cual es otro plano, de 0 a 255. */
const CUT = 34;
/** Cada cuántas miradas se buscan bordes: un segundo. */
const EDGES_EVERY = 4;
const THUMB = { width: 32, height: 18 };
const PATCH = { width: 20, height: 12 };

const luma = ({ data }: ImageData) =>
  Float32Array.from(
    { length: data.length / 4 },
    (_, index) =>
      0.299 * (data[index * 4] ?? 0) +
      0.587 * (data[index * 4 + 1] ?? 0) +
      0.114 * (data[index * 4 + 2] ?? 0),
  );
const difference = (a: Float32Array, b: Float32Array) =>
  a.reduce((sum, value, index) => sum + Math.abs(value - (b[index] ?? 0)), 0) / a.length;
/** Sin el brillo medio: un cambio de luz no es un gesto. */
const centered = (values: Float32Array) => {
  const mean = values.reduce((sum, value) => sum + value, 0) / values.length;
  return values.map((value) => value - mean);
};

const smallCanvas = ({ width, height }: { width: number; height: number }) => {
  const context = new OffscreenCanvas(width, height).getContext('2d', { willReadFrequently: true });
  if (!context) throw new Error('Sin lienzo');
  return context;
};

async function look({ assetId, ranges, size, facecam }: FacesRequest): Promise<Seen> {
  const file = (await mediaStore.get(assetId))?.file;
  if (!file) throw new Error('Falta el vídeo');
  env.wasm.wasmPaths = { wasm: RUNTIME.href };
  env.wasm.numThreads = 1;
  env.wasm.wasmBinary = await loadOnce(RUNTIME);
  const model = await InferenceSession.create(
    new Uint8Array(await loadOnce(new URL('/modelos/caras.onnx', self.location.origin))),
  );

  const times = ranges.flatMap(({ from, to }) =>
    Array.from({ length: Math.max(1, Math.ceil((to - from) / STEP)) }, (_, i) => from + i * STEP),
  );
  const width = Math.round(INPUT_SIDE * Math.min(1, size.width / size.height));
  const thumb = smallCanvas(THUMB);
  const patch = smallCanvas(PATCH);
  const patchAt = (canvas: OffscreenCanvas, [a, b]: [Point, Point], face: RawFace) => {
    const wide = face.width * 0.55;
    const tall = (wide * PATCH.height) / PATCH.width;
    const [x, y] = [(a.x + b.x) / 2 - wide / 2, (a.y + b.y) / 2 - tall / 2];
    patch.drawImage(canvas, x, y, wide, tall, 0, 0, PATCH.width, PATCH.height);
    return centered(luma(patch.getImageData(0, 0, PATCH.width, PATCH.height)));
  };

  const samples: FaceSample[] = [];
  let edges: EdgeMap | undefined;
  /** Entre qué dos miradas cambia el plano. */
  const changes: { sample: FaceSample; from: number }[] = [];
  let previous: { thumb: Float32Array; time: number } | undefined;
  let before: { face: RawFace; mouth: Float32Array; eyes: Float32Array }[] = [];
  for await (const { time, canvas } of sampleFrames(file, times, width)) {
    const context = canvas.getContext('2d') as OffscreenCanvasRenderingContext2D;
    thumb.drawImage(canvas, 0, 0, THUMB.width, THUMB.height);
    const small = luma(thumb.getImageData(0, 0, THUMB.width, THUMB.height));
    const follows = previous && time - previous.time <= STEP * 1.5 ? previous : undefined;
    const changed = follows !== undefined && difference(small, follows.thumb) > CUT;
    const cut = !follows || changed;
    previous = { thumb: small, time };
    const image = context.getImageData(0, 0, canvas.width, canvas.height);
    if (facecam && samples.length % EDGES_EVERY === 0) {
      edges ??= createEdgeMap(canvas.width, canvas.height);
      edges.add(luma(image));
    }
    const input = new Tensor('float32', toInput(image), [1, 3, INPUT_SIDE, INPUT_SIDE]);
    const raw = decodeFaces(await model.run({ [model.inputNames[0] ?? 'input']: input }));
    const now = raw.map((face) => ({
      ...{ face, mouth: patchAt(canvas, face.mouth, face), eyes: patchAt(canvas, face.eyes, face) },
    }));
    const faces = now.map(({ face, mouth, eyes }): SeenFace => {
      const same = cut
        ? undefined
        : before.find(
            (other) => Math.hypot(other.face.x - face.x, other.face.y - face.y) < face.width * 0.6,
          );
      // Mover la cabeza cambia todo; hablar, sobre todo la boca.
      const talk = same
        ? Math.max(0, difference(mouth, same.mouth) - 0.6 * difference(eyes, same.eyes))
        : 0;
      return {
        ...{ x: face.x / canvas.width, y: face.y / canvas.height },
        ...{ width: face.width / canvas.width, height: face.height / canvas.height },
        talk,
      };
    });
    before = now;
    const sample: FaceSample = { at: time, cut, faces };
    samples.push(sample);
    if (changed) changes.push({ sample, from: follows.time });
    self.postMessage({
      type: 'progress',
      value: samples.length / times.length,
    } satisfies FacesResponse);
  }
  await model.release();
  await refineCuts(file, changes);
  const camera = facecam ? findFacecam(samples) : undefined;
  return { samples, facecam: camera && { spot: camera, box: edges?.boxAround(camera) } };
}

const FINE_STEP = 1 / 60;
/** Busca el fotograma exacto de cada cambio: con el encuadre anterior, aunque sea un instante, se nota. */
async function refineCuts(file: Blob, changes: readonly { sample: FaceSample; from: number }[]) {
  const looks = changes.flatMap(({ sample, from }) =>
    Array.from({ length: Math.ceil((sample.at - from) / FINE_STEP) + 1 }, (_, index) => ({
      sample,
      time: Math.min(sample.at, from + index * FINE_STEP),
    })),
  );
  if (looks.length === 0) return;
  const thumb = smallCanvas(THUMB);
  const biggest = new Map<FaceSample, number>();
  let previous: { sample: FaceSample; image: Float32Array } | undefined;
  let index = 0;
  const times = looks.map(({ time }) => time);
  for await (const { time, canvas } of sampleFrames(file, times, THUMB.width * 4)) {
    const sample = looks[index++]?.sample;
    if (!sample) break;
    thumb.drawImage(canvas, 0, 0, THUMB.width, THUMB.height);
    const image = luma(thumb.getImageData(0, 0, THUMB.width, THUMB.height));
    if (previous?.sample === sample) {
      const jump = difference(image, previous.image);
      if (jump > (biggest.get(sample) ?? 0)) {
        biggest.set(sample, jump);
        sample.since = time;
      }
    }
    previous = { sample, image };
  }
}

self.onmessage = ({ data }: MessageEvent<FacesRequest>) => {
  look(data).then(
    (seen) => self.postMessage({ type: 'done', seen } satisfies FacesResponse),
    (error: unknown) =>
      self.postMessage({ type: 'failed', detail: String(error) } satisfies FacesResponse),
  );
};
