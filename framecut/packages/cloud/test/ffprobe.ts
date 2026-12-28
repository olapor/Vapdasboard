import { execFile } from 'node:child_process';
import { mkdtemp, rm, writeFile } from 'node:fs/promises';
import { tmpdir } from 'node:os';
import { join, resolve } from 'node:path';
import { z } from 'zod';
import type { MediaProbe, MediaSource, ProbeReport } from '../src';

const numeric = z.coerce.number();
const sideData = z.array(z.object({ rotation: numeric.optional() })).default([]);

const reportSchema = z.object({
  format: z.object({ duration: numeric.optional() }).default({}),
  streams: z
    .array(
      z.object({
        codec_type: z.string().optional(),
        codec_name: z.string().optional(),
        width: numeric.optional(),
        height: numeric.optional(),
        sample_aspect_ratio: z.string().optional(),
        avg_frame_rate: z.string().optional(),
        channels: numeric.optional(),
        sample_rate: numeric.optional(),
        disposition: z.object({ attached_pic: numeric.default(0) }).default({ attached_pic: 0 }),
        side_data_list: sideData,
      }),
    )
    .default([]),
  /** Solo en imágenes: el primer fotograma, ya decodificado. */
  frames: z
    .array(
      z.object({
        width: numeric.optional(),
        height: numeric.optional(),
        side_data_list: sideData,
      }),
    )
    .default([]),
});

export interface FfprobeOptions {
  binary?: string;
  timeoutMs?: number;
}

const STREAM_FIELDS =
  'stream=codec_type,codec_name,width,height,sample_aspect_ratio,avg_frame_rate,channels,sample_rate';
const ENTRIES = `format=duration:${STREAM_FIELDS}:stream_disposition=attached_pic:stream_side_data=rotation`;

/** El mismo análisis con `ffprobe`, para comprobar el de `createDemuxProbe` contra otro programa. */
export function createFfprobe({
  binary = 'ffprobe',
  timeoutMs = 30_000,
}: FfprobeOptions = {}): MediaProbe {
  const run = async (
    source: MediaSource,
    demuxer: string,
    args: readonly string[],
    maxBuffer: number,
  ) => {
    const folder = await mkdtemp(join(tmpdir(), 'framecut-ffprobe-'));
    try {
      const path = join(folder, 'original');
      await writeFile(path, await source.read(0, source.bytes));
      return await execute(path, demuxer, args, maxBuffer);
    } finally {
      await rm(folder, { recursive: true, force: true });
    }
  };
  const execute = (path: string, demuxer: string, args: readonly string[], maxBuffer: number) =>
    new Promise<string | undefined>((done, fail) => {
      execFile(
        binary,
        [
          ...['-v', 'error', '-protocol_whitelist', 'file'],
          ...['-format_whitelist', demuxer, '-f', demuxer],
          ...args,
          // El prefijo evita que un nombre se interprete como opción o como otro protocolo.
          ...['-i', `file:${resolve(path)}`],
        ],
        {
          timeout: timeoutMs,
          killSignal: 'SIGKILL',
          maxBuffer,
          // Next obliga a declarar NODE_ENV en todo entorno; aquí falta a propósito.
          env: { PATH: process.env['PATH'], LC_ALL: 'C' } as unknown as NodeJS.ProcessEnv,
        },
        (error, stdout) => {
          if (!error) done(stdout);
          // Un código de salida, o pasarse de tiempo o de salida, es culpa del archivo.
          else if (typeof error.code === 'number' || error.killed) done(undefined);
          else if (error.code === 'ERR_CHILD_PROCESS_STDIO_MAXBUFFER') done(undefined);
          else fail(new Error(`No se pudo ejecutar ffprobe (${error.code ?? error.signal})`));
        },
      );
    });

  return {
    async inspect(source, demuxer, image) {
      const entries = image ? `${ENTRIES}:frame=width,height:frame_side_data=rotation` : ENTRIES;
      const args = ['-show_entries', entries, '-of', 'json=c=1'];
      if (image) args.push('-read_intervals', '%+#1');
      const output = await run(source, demuxer, args, 1024 ** 2);
      return output === undefined ? undefined : parseReport(output);
    },

    async measure(source, demuxer) {
      const args = ['-show_entries', 'packet=pts_time,duration_time', '-of', 'csv=p=0'];
      const output = await run(source, demuxer, args, 64 * 1024 ** 2);
      let end = 0;
      for (const line of output?.split('\n') ?? []) {
        const [start = Number.NaN, duration = Number.NaN] = line.split(',').map(Number.parseFloat);
        if (Number.isFinite(start)) {
          end = Math.max(end, start + (Number.isFinite(duration) ? duration : 0));
        }
      }
      return end > 0 ? end : undefined;
    },
  };
}

function parseReport(output: string): ProbeReport | undefined {
  try {
    return reportSchema.safeParse(JSON.parse(output)).data;
  } catch {
    return undefined;
  }
}
