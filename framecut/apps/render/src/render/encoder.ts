import { spawn } from 'node:child_process';
import type { Writable } from 'node:stream';
import type { ExportSettings } from '@framecut/core';
import { RenderFailure } from '../failure';
import { childEnvironment } from './environment';
import type { RenderPlan } from './plan';

export interface EncoderOptions {
  ffmpeg: string;
  preset: string;
  /** Cero deja que lo decida x264. */
  threads: number;
}

export interface Encoder {
  pid: number;
  video: Writable;
  /** `undefined` si el proyecto no suena. */
  audio: Writable | undefined;
  /** Se resuelve cuando el archivo está completo. */
  finished: Promise<void>;
  kill: () => void;
}

const MAX_LOG = 4000;
/** Segundos entre fotogramas clave: permite saltar por el vídeo sin gastar demasiado en ellos. */
const KEYFRAME_SECONDS = 2;

/**
 * Lanza FFmpeg sin intérprete de órdenes. Nunca abre archivos de usuarios: solo recibe por tuberías
 * píxeles y muestras ya decodificados.
 */
export function startEncoder(plan: RenderPlan, output: string, options: EncoderOptions): Encoder {
  const sound = plan.samples > 0;
  const child = spawn(options.ffmpeg, encoderArguments(plan, output, options), {
    env: childEnvironment(),
    stdio: ['pipe', 'ignore', 'pipe', sound ? 'pipe' : 'ignore'],
  });
  let log = '';
  child.stderr?.setEncoding('utf8').on('data', (text: string) => {
    log = (log + text).slice(-MAX_LOG);
  });
  const finished = new Promise<void>((resolve, reject) => {
    child.on('error', (error) => {
      reject(new RenderFailure('encoder-failed', undefined, { cause: error }));
    });
    child.on('close', (code, signal) => {
      if (code === 0) resolve();
      else reject(new RenderFailure('encoder-failed', `${signal ?? code}: ${log}`));
    });
  });
  finished.catch(() => undefined); // Lo atiende quien espera; puede no estar esperando todavía.
  const video = child.stdin as Writable;
  const audio = sound ? (child.stdio[3] as Writable) : undefined;
  // Si FFmpeg muere, la tubería se rompe. La causa la da `finished`.
  for (const pipe of [video, audio]) pipe?.on('error', () => undefined);
  return {
    pid: child.pid ?? -1,
    video,
    audio,
    finished,
    kill: () => void child.kill('SIGKILL'),
  };
}

function encoderArguments(
  { settings, document, samples }: RenderPlan,
  output: string,
  { preset, threads }: EncoderOptions,
): string[] {
  const { width, height, frameRate } = settings;
  const rate = `${frameRate.num}/${frameRate.den}`;
  const video = ['-f', 'rawvideo', '-pixel_format', 'rgba', '-video_size', `${width}x${height}`];
  const audio = ['-f', 'f32le', '-ar', `${document.settings.sampleRate}`, '-ac', '2'];
  return [
    ...['-hide_banner', '-nostdin', '-nostats', '-loglevel', 'error', '-n'],
    ...video,
    ...['-framerate', rate, '-thread_queue_size', '2', '-i', 'pipe:0'],
    ...(samples > 0 ? [...audio, '-i', 'pipe:3', '-map', '0:v:0', '-map', '1:a:0'] : []),
    ...['-vf', VIDEO_FILTER],
    ...videoArguments(settings, preset, threads),
    ...['-c:a', 'aac', '-b:a', `${settings.audioBitrate}`],
    ...['-map_metadata', '-1', '-movflags', '+faststart', '-f', 'mp4', output],
  ];
}

/** Del RGB completo del lienzo al rango limitado de BT.709, dando la vuelta a las filas. */
const VIDEO_FILTER = [
  'vflip',
  'scale=in_range=pc:out_range=tv:out_color_matrix=bt709:flags=bicubic+accurate_rnd+full_chroma_inp',
  'format=yuv420p',
  'setparams=range=tv:color_primaries=bt709:color_trc=bt709:colorspace=bt709',
].join(',');

function videoArguments(
  { videoBitrate, frameRate }: ExportSettings,
  preset: string,
  threads: number,
): string[] {
  const keyframes = Math.round((KEYFRAME_SECONDS * frameRate.num) / frameRate.den);
  return [
    ...['-c:v', 'libx264', '-preset', preset, '-profile:v', 'high', '-threads', `${threads}`],
    ...['-b:v', `${videoBitrate}`, '-maxrate', `${Math.round(videoBitrate * 1.5)}`],
    ...['-bufsize', `${videoBitrate * 2}`, '-g', `${keyframes}`],
    ...['-color_range', 'tv', '-colorspace', 'bt709'],
    ...['-color_primaries', 'bt709', '-color_trc', 'bt709'],
  ];
}
