import { execFile } from 'node:child_process';
import { open } from 'node:fs/promises';
import { promisify } from 'node:util';
import { FLICKS_PER_SECOND, frameDuration } from '@framecut/core';
import { z } from 'zod';
import { RenderFailure } from '../failure';
import { childEnvironment } from './environment';
import type { RenderPlan } from './plan';

const run = promisify(execFile);
/** El sonido va en bloques de 1024 muestras: puede sobrar parte del último. */
const AUDIO_BLOCK = 1024;

const count = z.coerce.number().int();
const videoSchema = z.object({
  codec_type: z.literal('video'),
  codec_name: z.string(),
  profile: z.string(),
  pix_fmt: z.string(),
  width: z.number(),
  height: z.number(),
  r_frame_rate: z.string(),
  avg_frame_rate: z.string(),
  nb_read_packets: count,
  duration: z.coerce.number(),
  color_range: z.string(),
  color_space: z.string(),
  color_transfer: z.string(),
  color_primaries: z.string(),
});
const audioSchema = z.object({
  codec_type: z.literal('audio'),
  codec_name: z.string(),
  sample_rate: count,
  channels: z.number(),
  duration: z.coerce.number(),
});
const probeSchema = z.object({
  streams: z.array(z.discriminatedUnion('codec_type', [videoSchema, audioSchema])),
  format: z.object({ size: count, duration: z.coerce.number() }),
});

export interface VerifiedOutput {
  bytes: number;
  seconds: number;
}

/** Comprueba que el archivo es exactamente lo que se pidió antes de darlo por bueno. */
export async function verifyOutput(
  path: string,
  plan: RenderPlan,
  ffprobe: string,
  signal: AbortSignal,
): Promise<VerifiedOutput> {
  try {
    const { format, streams } = await probe(path, ffprobe, signal);
    const actual = Object.fromEntries(streams.map((stream) => [stream.codec_type, stream]));
    const problems = [
      ...mismatches(actual.video, expectedVideo(plan)),
      ...mismatches(actual.audio, expectedAudio(plan)),
    ];
    const seconds = videoSeconds(plan);
    const tolerance = (1.5 * AUDIO_BLOCK) / plan.document.settings.sampleRate;
    for (const { codec_type: type, duration } of streams) {
      if (Math.abs(duration - seconds) > (type === 'video' ? 0.001 : tolerance)) {
        problems.push(`${type} dura ${duration} en vez de ${seconds}`);
      }
    }
    if (!(await isFastStart(path))) problems.push('índice al final');
    if (problems.length > 0) throw new RenderFailure('output-invalid', problems.join('; '));
    return { bytes: format.size, seconds };
  } catch (error) {
    signal.throwIfAborted();
    if (error instanceof RenderFailure) throw error;
    throw new RenderFailure('output-invalid', undefined, { cause: error });
  }
}

const videoSeconds = ({ frames, settings }: RenderPlan) =>
  (frames * frameDuration(settings.frameRate)) / FLICKS_PER_SECOND;

async function probe(path: string, ffprobe: string, signal: AbortSignal) {
  const { stdout } = await run(
    ffprobe,
    [
      ...['-v', 'error', '-protocol_whitelist', 'file', '-count_packets'],
      ...['-show_streams', '-show_format', '-of', 'json', path],
    ],
    { env: childEnvironment(), signal, timeout: 120_000, killSignal: 'SIGKILL' },
  );
  return probeSchema.parse(JSON.parse(stdout));
}

function expectedVideo({ settings, frames }: RenderPlan) {
  const rate = `${settings.frameRate.num}/${settings.frameRate.den}`;
  return {
    codec_name: 'h264',
    profile: 'High',
    pix_fmt: 'yuv420p',
    width: settings.width,
    height: settings.height,
    r_frame_rate: rate,
    avg_frame_rate: rate,
    nb_read_packets: frames,
    color_range: 'tv',
    color_space: 'bt709',
    color_transfer: 'bt709',
    color_primaries: 'bt709',
  };
}

const expectedAudio = ({ samples, document }: RenderPlan) =>
  samples > 0
    ? { codec_name: 'aac', sample_rate: document.settings.sampleRate, channels: 2 }
    : undefined;

function mismatches(
  actual: Record<string, unknown> | undefined,
  expected: Record<string, string | number> | undefined,
): string[] {
  if (!actual || !expected) return actual === expected ? [] : ['pista de más o de menos'];
  return Object.entries(expected).flatMap(([field, value]) =>
    actual[field] === value ? [] : [`${field}: ${String(actual[field])} en vez de ${value}`],
  );
}

/** El índice (`moov`) va antes que los datos (`mdat`): el vídeo empieza a verse sin bajarlo entero. */
export async function isFastStart(path: string): Promise<boolean> {
  const file = await open(path);
  try {
    const header = Buffer.alloc(16);
    for (let position = 0; ;) {
      const { bytesRead } = await file.read(header, 0, 16, position);
      if (bytesRead < 8) return false;
      const type = header.toString('latin1', 4, 8);
      if (type === 'moov') return true;
      if (type === 'mdat') return false;
      const short = header.readUInt32BE(0);
      const size = short === 1 ? Number(header.readBigUInt64BE(8)) : short;
      if (size < 8) return false;
      position += size;
    }
  } finally {
    await file.close();
  }
}
