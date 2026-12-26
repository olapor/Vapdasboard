import { env, pipeline } from '@huggingface/transformers';
import type { AutomaticSpeechRecognitionPipeline } from '@huggingface/transformers';
import {
  audibleStretch,
  createAudioMixer,
  SPEECH_MARGIN,
  SPEECH_MIX_RATE,
  SPEECH_RATE,
  toSpeech,
} from '@framecut/engine';
import { FLICKS_PER_SECOND, settleChunks } from '@framecut/core';
import type { AudioSegment, SpokenChunk } from '@framecut/core';
import { mediaStore } from '@/data';
import { SPEECH_CACHE, SPEECH_MODEL, SPEECH_MODEL_REVISION, SPEECH_READY } from './speech-model';
import type { SpeechLanguage } from './speech-model';

export interface TranscribeRequest {
  segments: AudioSegment[];
  language: SpeechLanguage;
}

export type TranscribeFailure = 'network' | 'failed';

export type TranscribeResponse =
  | { type: 'downloading'; loaded: number; total: number }
  | { type: 'preparing' }
  /** En segundos de la timeline. */
  | { type: 'listening'; done: number; total: number }
  | { type: 'done'; chunks: SpokenChunk[] }
  | { type: 'failed'; code: TranscribeFailure };

/** Lo máximo que Whisper escucha de una vez. */
const WINDOW_SECONDS = 30;

const send = (response: TranscribeResponse) => self.postMessage(response);

/** Lo que hay que descargar no ha llegado. Se distingue porque tiene arreglo: volver a probar. */
class DownloadError extends Error {}

const download = async (...args: Parameters<typeof fetch>): Promise<Response> => {
  try {
    const response = await fetch(...args);
    // La biblioteca pregunta por archivos opcionales, y de esos no hace falta quejarse.
    if (response.ok || response.status === 404) return response;
    throw new Error(`${response.status} ${response.statusText}`);
  } catch (error) {
    failedDownload = true;
    throw new DownloadError(String(error));
  }
};
let failedDownload = false;

async function loadRuntime(): Promise<ArrayBuffer> {
  // Se sirve desde la propia aplicación: por defecto vendría de un tercero.
  const url = new URL('onnxruntime-web/ort-wasm-simd-threaded.wasm', import.meta.url);
  const cache = await caches.open(SPEECH_CACHE);
  const saved = await cache.match(url);
  if (saved) return saved.arrayBuffer();
  const response = await download(url);
  if (!response.ok) throw new DownloadError(response.statusText);
  await cache.put(url, response.clone());
  return response.arrayBuffer();
}

async function loadModel(): Promise<AutomaticSpeechRecognitionPipeline> {
  const cache = await caches.open(SPEECH_CACHE);
  const saved = (await cache.match(SPEECH_READY)) !== undefined;
  env.cacheKey = SPEECH_CACHE;
  env.useWasmCache = false;
  env.allowLocalModels = false;
  env.fetch = download;
  const { wasm } = env.backends.onnx;
  if (!wasm) throw new Error('Falta el motor');
  wasm.wasmBinary = await loadRuntime();
  const model = await pipeline('automatic-speech-recognition', SPEECH_MODEL, {
    revision: SPEECH_MODEL_REVISION,
    device: 'wasm',
    dtype: 'q8',
    progress_callback: (progress) => {
      if (progress.status !== 'progress_total' || saved) return;
      const { loaded, total } = progress;
      send(loaded < total ? { type: 'downloading', loaded, total } : { type: 'preparing' });
    },
  });
  await cache.put(SPEECH_READY, new Response(''));
  return model;
}

async function transcribe({ segments, language }: TranscribeRequest): Promise<SpokenChunk[]> {
  send({ type: 'preparing' });
  const model = await loadModel();
  const mixer = createAudioMixer(async (assetId) => (await mediaStore.get(assetId))?.file);
  const total =
    Math.max(...segments.map(({ start, duration }) => start + duration)) / FLICKS_PER_SECOND;

  const listen = async (from: number): Promise<Float32Array> => {
    const seconds = Math.min(WINDOW_SECONDS, total - from);
    const mix = await mixer.mix(
      segments,
      SPEECH_MIX_RATE,
      Math.round(from * SPEECH_MIX_RATE) - SPEECH_MARGIN,
      Math.ceil(seconds * SPEECH_MIX_RATE) + 2 * SPEECH_MARGIN,
    );
    return toSpeech(mix);
  };

  const chunks: SpokenChunk[] = [];
  let at = 0;
  while (at < total) {
    send({ type: 'listening', done: at, total });
    let samples = await listen(at);
    let stretch = audibleStretch(samples);
    if (!stretch) {
      at += WINDOW_SECONDS;
      continue;
    }
    const skipped = stretch.from / SPEECH_RATE;
    if (skipped > 1) {
      // Tras un silencio se vuelve a leer, para darle al modelo un tramo entero.
      at += skipped;
      samples = await listen(at);
      stretch = audibleStretch(samples) ?? stretch;
    }
    const heard = samples.slice(0, stretch.to);
    const seconds = heard.length / SPEECH_RATE;
    const output = await model(heard, { language, task: 'transcribe', return_timestamps: true });
    const found = (Array.isArray(output) ? output[0] : output)?.chunks ?? [];
    const last = stretch.ended || at + seconds >= total - 0.1;
    const { settled, next } = settleChunks(found as SpokenChunk[], seconds, last);
    for (const { timestamp, text } of settled) {
      const [from, to] = timestamp;
      chunks.push({ timestamp: [at + from, at + Math.min(to ?? seconds, seconds)], text });
    }
    at += next;
  }
  send({ type: 'listening', done: total, total });
  mixer.dispose();
  return chunks;
}

self.onmessage = ({ data }: MessageEvent<TranscribeRequest>) => {
  transcribe(data).then(
    (chunks) => send({ type: 'done', chunks }),
    (error: unknown) => {
      console.error(error);
      send({ type: 'failed', code: failedDownload ? 'network' : 'failed' });
    },
  );
};
