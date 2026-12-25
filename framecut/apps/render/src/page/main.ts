import '@fontsource-variable/archivo/wdth.css';
import { audioSegments, frameDuration } from '@framecut/core';
import { createAudioMixer, createSceneRenderer, RenderError } from '@framecut/engine';
import type { LoadMedia, SourceProblem } from '@framecut/engine';
import { frameBytes } from '../protocol';
import type { PageApi, PageJob, PageOutcome, TrackName } from '../protocol';

/** Existe porque Chromium se abre con `--expose-gc`. */
declare const gc: (() => void) | undefined;

/** Bloques de sonido por segundo. */
const BLOCKS_PER_SECOND = 2;

class MediaProblem extends Error {
  constructor(readonly problem: SourceProblem) {
    super(problem.reason);
  }
}

async function renderJob(job: PageJob): Promise<PageOutcome> {
  const load = importedFiles(job.assetIds);
  // Sin sus fuentes, los textos saldrían con otra letra: mejor fallar que exportarlos así.
  await Promise.all([...document.fonts].map((font) => font.load()));
  try {
    await Promise.all([renderVideo(job, load), job.samples > 0 && renderAudio(job, load)]);
    return { ok: true };
  } catch (error) {
    if (error instanceof MediaProblem) {
      const { assetId, reason } = error.problem;
      return { ok: false, reason: 'media', assetId, problem: reason };
    }
    if (error instanceof RenderError) return { ok: false, reason: 'graphics' };
    throw error;
  }
}

/** Los archivos llegan por un control de la página: Chromium los lee del disco por fragmentos. */
function importedFiles(assetIds: readonly string[]): LoadMedia {
  const input = document.querySelector<HTMLInputElement>('#media');
  const files = new Map(assetIds.map((id, index) => [id, input?.files?.[index]]));
  return (assetId) => Promise.resolve(files.get(assetId));
}

async function renderVideo(
  { document: project, settings, frames }: PageJob,
  load: LoadMedia,
): Promise<void> {
  const { width, height, frameRate } = settings;
  const canvas = new OffscreenCanvas(width, height);
  const renderer = createSceneRenderer({ canvas, load });
  const pixels = new Uint8Array(frameBytes(settings));
  const step = frameDuration(frameRate);
  const send = sender('video');
  for (let index = 0; index < frames; index++) {
    assertReadable(await renderer.renderNext(project, index * step));
    readPixels(canvas, pixels);
    await send(pixels);
  }
  await send.flush();
  renderer.dispose();
}

/** Hay que llamarla justo después de dibujar: el lienzo no conserva su contenido. */
function readPixels(canvas: OffscreenCanvas, pixels: Uint8Array): void {
  const gl = canvas.getContext('webgl2');
  if (!gl) throw new RenderError('webgl-unavailable');
  gl.bindFramebuffer(gl.FRAMEBUFFER, null);
  gl.readPixels(0, 0, canvas.width, canvas.height, gl.RGBA, gl.UNSIGNED_BYTE, pixels);
  if (gl.isContextLost()) throw new RenderError('context-lost');
}

async function renderAudio(
  { document: project, samples }: PageJob,
  load: LoadMedia,
): Promise<void> {
  const { sampleRate } = project.settings;
  const segments = audioSegments(project);
  const mixer = createAudioMixer(load);
  const send = sender('audio');
  const blockSize = sampleRate / BLOCKS_PER_SECOND;
  for (let start = 0; start < samples; start += blockSize) {
    const count = Math.min(blockSize, samples - start);
    const { left, right, problems } = await mixer.mix(segments, sampleRate, start, count);
    assertReadable(problems);
    const block = new Float32Array(count * 2);
    for (let i = 0; i < count; i++) {
      block[i * 2] = clip(left[i]);
      block[i * 2 + 1] = clip(right[i]);
    }
    await send(new Uint8Array(block.buffer));
  }
  await send.flush();
  mixer.dispose();
}

/** El mezclador no limita: se recorta igual que hace el navegador al reproducir. */
const clip = (value = 0) => Math.min(1, Math.max(-1, value));

function assertReadable([problem]: readonly SourceProblem[]): void {
  if (problem) throw new MediaProblem(problem);
}

/**
 * Envía bloques en orden. Mientras viaja uno se prepara el siguiente, pero nunca más: el servidor
 * responde cuando FFmpeg lo ha aceptado, y eso frena a la página si codificar es más lento.
 */
function sender(track: TrackName) {
  let index = 0;
  let sending: Promise<void> = Promise.resolve();
  const post = async (bytes: Uint8Array<ArrayBuffer>, position: number) => {
    // Con un `Blob`, Playwright no recibe también una copia del contenido: es diez veces más rápido.
    const body = new Blob([bytes]);
    const response = await fetch(`./${track}/${position}`, { method: 'POST', body });
    if (!response.ok) throw new Error(`${track} ${position}: ${response.status}`);
    releaseSent(bytes.length);
  };
  const send = async (bytes: Uint8Array<ArrayBuffer>) => {
    await sending;
    sending = post(bytes, index++);
    // El fallo se atiende en la siguiente espera; sin esto, constaría además como no controlado.
    sending.catch(() => undefined);
  };
  return Object.assign(send, { flush: () => sending });
}

/** Bytes enviados que pueden seguir ocupando memoria. */
const MAX_UNRELEASED = 64 * 1024 ** 2;
let unreleased = 0;

/**
 * El contenido de un `Blob` vive en otro proceso, así que V8 no lo tiene en cuenta y puede tardar
 * cientos de fotogramas en soltarlo: Chromium se queda antes sin sitio y la película se interrumpe.
 */
function releaseSent(bytes: number): void {
  unreleased += bytes;
  if (unreleased < MAX_UNRELEASED) return;
  unreleased = 0;
  if (typeof gc !== 'function') throw new Error('Falta --expose-gc');
  gc();
}

const api: PageApi = { renderJob };
Object.assign(window, api);
