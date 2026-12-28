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
import { FLICKS_PER_SECOND, settleWords, withoutEcho } from '@framecut/core';
import type { AudioSegment, SpokenWord } from '@framecut/core';
import { mediaStore } from '@/data';
import {
  PRECISE_MODEL,
  PRECISE_MODEL_REVISION,
  PRECISE_READY,
  SPEECH_CACHE,
  SPEECH_MODEL,
  SPEECH_MODEL_REVISION,
  SPEECH_READY,
} from './speech-model';
import type { SpeechLanguage } from './speech-model';

export interface TranscribeRequest {
  segments: AudioSegment[];
  language: SpeechLanguage;
  /** Con el modelo grande. */
  precise?: boolean;
}

export type TranscribeFailure = 'network' | 'failed';

export type TranscribeResponse =
  | { type: 'downloading'; loaded: number; total: number }
  | { type: 'preparing' }
  /** En segundos de la timeline. */
  | { type: 'listening'; done: number; total: number }
  | { type: 'done'; words: SpokenWord[] }
  | { type: 'failed'; code: TranscribeFailure };

/** El motor. Se sirve desde la propia aplicación. */
const RUNTIME = new URL('onnxruntime-web/ort-wasm-simd-threaded.wasm', import.meta.url);

/** Lo máximo que Whisper escucha de una vez. */
const WINDOW_SECONDS = 30;

/** La última puede venir sin final. */
interface HeardWord {
  timestamp: [number, number | null];
  text: string;
}

const send = (response: TranscribeResponse) => self.postMessage(response);

/** Lo que hay que descargar no ha llegado. Se distingue porque tiene arreglo: volver a probar. */
let failedDownload = false;

/**
 * La biblioteca pregunta antes por los archivos de la última versión, y aquí todo sale de la fijada. Así, además,
 * lo guardado basta para trabajar sin conexión.
 */
const download = async (input: string | URL, init?: RequestInit): Promise<Response> => {
  const revision = String(input).includes(PRECISE_MODEL)
    ? PRECISE_MODEL_REVISION
    : SPEECH_MODEL_REVISION;
  const url = String(input).replace('/resolve/main/', `/resolve/${revision}/`);
  const saved = await (await caches.open(SPEECH_CACHE)).match(url, { ignoreVary: true });
  if (saved) return saved;
  try {
    const response = await fetch(url, init);
    // La biblioteca pregunta por archivos opcionales, y de esos no hace falta quejarse.
    if (response.ok || response.status === 404) return response;
    throw new Error(`${response.status} ${response.statusText}`);
  } catch (error) {
    failedDownload = true;
    throw error;
  }
};

async function loadRuntime(): Promise<ArrayBuffer> {
  const cache = await caches.open(SPEECH_CACHE);
  const saved = await cache.match(RUNTIME);
  if (saved) return saved.arrayBuffer();
  const response = await download(RUNTIME);
  if (!response.ok) throw new Error(response.statusText);
  await cache.put(RUNTIME, response.clone());
  return response.arrayBuffer();
}

async function loadModel(precise: boolean): Promise<AutomaticSpeechRecognitionPipeline> {
  const ready = precise ? PRECISE_READY : SPEECH_READY;
  const cache = await caches.open(SPEECH_CACHE);
  const saved = (await cache.match(ready)) !== undefined;
  env.cacheKey = SPEECH_CACHE;
  env.useWasmCache = false;
  env.allowLocalModels = false;
  env.fetch = download;
  const { wasm } = env.backends.onnx;
  if (!wasm) throw new Error('Falta el motor');
  // Sin esto, la biblioteca pediría a un tercero la otra mitad del motor, que aquí ya va incluida.
  wasm.wasmPaths = { wasm: RUNTIME.href };
  wasm.numThreads = 1;
  wasm.wasmBinary = await loadRuntime();
  const model = await pipeline(
    'automatic-speech-recognition',
    precise ? PRECISE_MODEL : SPEECH_MODEL,
    {
      revision: precise ? PRECISE_MODEL_REVISION : SPEECH_MODEL_REVISION,
      device: 'wasm',
      dtype: 'q8',
      progress_callback: (progress) => {
        if (progress.status !== 'progress_total' || saved) return;
        const { loaded, total } = progress;
        send(loaded < total ? { type: 'downloading', loaded, total } : { type: 'preparing' });
      },
    },
  );
  await cache.put(ready, new Response(''));
  return model;
}

async function transcribe({
  segments,
  language,
  precise = false,
}: TranscribeRequest): Promise<SpokenWord[]> {
  send({ type: 'preparing' });
  const model = await loadModel(precise);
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

  const words: SpokenWord[] = [];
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
    const output = await model(heard, { language, task: 'transcribe', return_timestamps: 'word' });
    const heardWords = ((Array.isArray(output) ? output[0] : output)?.chunks ?? []) as HeardWord[];
    const found = heardWords.map(({ timestamp: [start, end], text }) => ({
      start: Math.min(start, seconds),
      end: Math.min(end ?? seconds, seconds),
      text,
    }));
    const last = stretch.ended || at + seconds >= total - 0.1;
    const { settled, next } = settleWords(found, seconds, last);
    for (const { start, end, text } of withoutEcho(settled, words.at(-1))) {
      words.push({ start: at + start, end: at + end, text });
    }
    at += next;
  }
  send({ type: 'listening', done: total, total });
  mixer.dispose();
  return words;
}

self.onmessage = ({ data }: MessageEvent<TranscribeRequest>) => {
  transcribe(data).then(
    (words) => send({ type: 'done', words }),
    (error: unknown) => {
      console.error(error);
      send({ type: 'failed', code: failedDownload ? 'network' : 'failed' });
    },
  );
};
