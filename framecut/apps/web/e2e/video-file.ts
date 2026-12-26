import { execFileSync } from 'node:child_process';
import { readFileSync } from 'node:fs';

const OPTIONS = { maxBuffer: 2 ** 31 - 1 };

const probe = (file: string, ...args: string[]) =>
  JSON.parse(
    execFileSync('ffprobe', ['-v', 'error', '-of', 'json', ...args, file], OPTIONS).toString(),
  ) as Record<string, unknown>;

export interface StreamInfo {
  codec_name: string;
  codec_type: 'video' | 'audio';
  profile: string;
  width: number;
  height: number;
  pix_fmt: string;
  color_range: string;
  color_space: string;
  color_transfer: string;
  color_primaries: string;
  r_frame_rate: string;
  avg_frame_rate: string;
  nb_read_frames: string;
  sample_rate: string;
  channels: number;
  start_time: string;
  duration: string;
}

/** Lo que dice `ffprobe`, contando los fotogramas de verdad: los decodifica uno a uno. */
export function describe(file: string) {
  const result = probe(file, '-show_streams', '-show_format', '-count_frames');
  const streams = result['streams'] as StreamInfo[];
  const video = streams.find((stream) => stream.codec_type === 'video');
  const audio = streams.find((stream) => stream.codec_type === 'audio');
  if (!video || !audio) throw new Error('Falta la pista de vídeo o la de audio');
  return { video, audio, format: result['format'] as { duration: string; bit_rate: string } };
}

/** Marcas de tiempo de los fotogramas, en la unidad de la pista. */
export function frameTimes(file: string): { pts: number[]; timeBase: string } {
  const result = probe(file, '-select_streams', 'v', '-show_packets', '-show_streams');
  const packets = result['packets'] as { pts: number }[];
  const [stream] = result['streams'] as { time_base: string }[];
  return {
    pts: packets.map((packet) => packet.pts).sort((a, b) => a - b),
    timeBase: stream?.time_base ?? '',
  };
}

/** Cajas de primer nivel del MP4, en orden. */
export function boxes(file: string): string[] {
  const data = readFileSync(file);
  const names: string[] = [];
  for (let at = 0; at < data.length;) {
    names.push(data.toString('latin1', at + 4, at + 8));
    const size = data.readUInt32BE(at);
    at += size === 1 ? Number(data.readBigUInt64BE(at + 8)) : size;
  }
  return names;
}

const ffmpeg = (...args: string[]) =>
  execFileSync('ffmpeg', ['-v', 'error', '-nostdin', ...args], OPTIONS);

const TO_RGB =
  'scale=in_color_matrix=bt709:in_range=tv:out_range=pc:sws_flags=accurate_rnd+bicubic';

/** Un fotograma en RGBA, según FFmpeg. Interpreta el color como BT.709 limitado, no como diga el archivo. */
export function readFrame(file: string, frame: number) {
  const { width, height } = describeSize(file);
  const data = ffmpeg(
    ...['-i', file, '-vf', `select=eq(n\\,${frame}),${TO_RGB}`, '-frames:v', '1'],
    ...['-pix_fmt', 'rgba', '-f', 'rawvideo', '-'],
  );
  return { width, height, data: new Uint8Array(data) };
}

/** Todos los fotogramas, reducidos a `width`×`height`, en RGB seguido. */
export function readSmall(file: string, width: number, height: number): Uint8Array[] {
  const data = ffmpeg(
    // Primero a RGB: promediar directamente desde YUV, FFmpeg lo hace por aproximación.
    ...['-i', file, '-vf', `${TO_RGB},format=rgb24,scale=${width}:${height}:flags=area`],
    ...['-fps_mode', 'passthrough', '-pix_fmt', 'rgb24', '-f', 'rawvideo', '-'],
  );
  const size = width * height * 3;
  return Array.from({ length: data.length / size }, (_, i) =>
    data.subarray(i * size, (i + 1) * size),
  );
}

function describeSize(file: string) {
  const [stream] = probe(file, '-select_streams', 'v', '-show_streams')['streams'] as StreamInfo[];
  if (!stream) throw new Error('Sin vídeo');
  return stream;
}

/** Sonido decodificado, un canal, colocado en su sitio según las marcas de tiempo del archivo. */
export function readSound(file: string, channel = 0): Float32Array {
  const data = ffmpeg(
    ...['-i', file, '-vn', '-af', `aresample=async=1:first_pts=0,pan=mono|c0=c${channel}`],
    ...['-c:a', 'pcm_f32le', '-f', 'f32le', '-'],
  );
  return new Float32Array(new Uint8Array(data).buffer);
}

interface Picture {
  width: number;
  height: number;
  data: Uint8Array;
}

/** Los planos Y, U y V de una imagen RGBA, reducido el color a la mitad como en cualquier H.264. */
function toPlanes({ width, height, data }: Picture): Uint8Array[] {
  const planar = execFileSync(
    'ffmpeg',
    [
      ...[
        '-v',
        'error',
        '-f',
        'rawvideo',
        '-pix_fmt',
        'rgba',
        '-s',
        `${width}x${height}`,
        '-i',
        '-',
      ],
      ...['-vf', 'scale=out_color_matrix=bt709:out_range=tv:sws_flags=accurate_rnd+bicubic'],
      ...['-pix_fmt', 'yuv420p', '-f', 'rawvideo', '-'],
    ],
    { ...OPTIONS, input: data },
  );
  const luma = width * height;
  return [
    planar.subarray(0, luma),
    planar.subarray(luma, luma * 1.25),
    planar.subarray(luma * 1.25, luma * 1.5),
  ];
}

export interface Difference {
  /** Relación señal-ruido en decibelios: la peor de luz y color. */
  psnr: number;
  /**
   * Mayor diferencia, en niveles de 0 a 255, entre las medias de cada zona de una cuadrícula de 8×8.
   * Un cambio de matriz o de rango la dispara; el ruido de la compresión, no.
   */
  shift: number;
}

/**
 * Compara dos imágenes RGBA. Luz y color se miden por separado, y el color a mitad de resolución:
 * perderla es propio del formato y no un fallo.
 */
export function compare(a: Picture, b: Picture): Difference {
  const second = toPlanes(b);
  const planes = toPlanes(a).map((plane, index) => {
    const width = index === 0 ? a.width : a.width / 2;
    const height = plane.length / width;
    const other = second[index] ?? plane;
    const zones = new Float64Array(64);
    let squares = 0;
    for (let i = 0; i < plane.length; i++) {
      const difference = (plane[i] ?? 0) - (other[i] ?? 0);
      squares += difference ** 2;
      const row = Math.floor((Math.floor(i / width) * 8) / height);
      const zone = row * 8 + Math.floor(((i % width) * 8) / width);
      zones[zone] = (zones[zone] ?? 0) + difference;
    }
    return {
      psnr: 10 * Math.log10(255 ** 2 / (squares / plane.length)),
      shift: Math.max(...zones.map((sum) => Math.abs(sum) / (plane.length / 64))),
    };
  });
  return {
    psnr: Math.min(...planes.map((plane) => plane.psnr)),
    shift: Math.max(...planes.map((plane) => plane.shift)),
  };
}

/** Instantes en los que empieza cada tramo en que se cumple una condición. */
const starts = (count: number, rate: number, active: (index: number) => boolean) => {
  const times: number[] = [];
  let last = -Infinity;
  for (let i = 0; i < count; i++) {
    if (!active(i)) continue;
    if (i - last > rate * 0.3) times.push(i / rate);
    last = i;
  }
  return times;
};

/** Destellos y pitidos de la claqueta en un vídeo exportado, en segundos. */
export function clapper(file: string): { flashes: number[]; beeps: number[] } {
  const [num = 25, den = 1] = describeSize(file).r_frame_rate.split('/').map(Number);
  const small = readSmall(file, 2, 2);
  const sound = readSound(file);
  return {
    flashes: starts(small.length, num / den, (i) => (small[i]?.[0] ?? 0) > 128),
    beeps: starts(sound.length, 48_000, (i) => Math.abs(sound[i] ?? 0) > 0.2),
  };
}

/** Tamaño de un GIF y lo que dura cada fotograma, en segundos. */
export function gifFrames(file: string) {
  const result = probe(file, '-show_packets', '-show_streams');
  const [stream] = result['streams'] as StreamInfo[];
  if (stream?.codec_name !== 'gif') throw new Error('No es un GIF');
  const packets = result['packets'] as { duration_time: string }[];
  const delays = packets.map((packet) => Number(packet.duration_time));
  return { width: stream.width, height: stream.height, delays };
}
