import { execFile } from 'node:child_process';
import { resolve } from 'node:path';
import { z } from 'zod';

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

export type ProbeReport = z.infer<typeof reportSchema>;
export type ProbeStream = ProbeReport['streams'][number];

export interface MediaProbe {
  /** `undefined` si el archivo no se puede leer. Un fallo del propio programa lanza un error. */
  inspect(path: string, demuxer: string, image: boolean): Promise<ProbeReport | undefined>;
  /** Final del último paquete, en segundos. Para archivos sin duración escrita. */
  measure(path: string, demuxer: string): Promise<number | undefined>;
}

export interface FfprobeOptions {
  binary?: string;
  timeoutMs?: number;
}

const STREAM_FIELDS =
  'stream=codec_type,codec_name,width,height,sample_aspect_ratio,avg_frame_rate,channels,sample_rate';
const ENTRIES = `format=duration:${STREAM_FIELDS}:stream_disposition=attached_pic:stream_side_data=rotation`;

/**
 * Ejecuta `ffprobe` sobre un archivo local que puede ser hostil: sin intérprete de órdenes, con un único
 * lector permitido, sin protocolos de red, con tiempo y salida limitados, y sin heredar el entorno, donde
 * están las claves del servidor. El aislamiento de memoria, CPU y red lo pone el contenedor.
 */
export function createFfprobe({
  binary = 'ffprobe',
  timeoutMs = 30_000,
}: FfprobeOptions = {}): MediaProbe {
  const run = (path: string, demuxer: string, args: readonly string[], maxBuffer: number) =>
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
    async inspect(path, demuxer, image) {
      const entries = image ? `${ENTRIES}:frame=width,height:frame_side_data=rotation` : ENTRIES;
      const args = ['-show_entries', entries, '-of', 'json=c=1'];
      if (image) args.push('-read_intervals', '%+#1');
      const output = await run(path, demuxer, args, 1024 ** 2);
      return output === undefined ? undefined : parseReport(output);
    },

    async measure(path, demuxer) {
      const args = ['-show_entries', 'packet=pts_time,duration_time', '-of', 'csv=p=0'];
      const output = await run(path, demuxer, args, 64 * 1024 ** 2);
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
