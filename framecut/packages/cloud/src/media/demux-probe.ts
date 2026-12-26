import { open } from 'node:fs/promises';
import {
  ADTS,
  FilePathSource,
  FLAC,
  Input,
  MATROSKA,
  MP3,
  MP4,
  OGG,
  QTFF,
  WAVE,
  WEBM,
} from 'mediabunny';
import type { InputFormat } from 'mediabunny';
import { sniffContainer } from './container';
import type { MediaProbe, ProbeReport, ProbeStream } from './ffprobe';
import { readImageSize } from './image-size';

/** Un único lector por formato, el que ya ha dictado el contenido. Ninguno abre direcciones externas. */
const FORMATS: Record<string, InputFormat[]> = {
  mov: [MP4, QTFF],
  matroska: [WEBM, MATROSKA],
  mp3: [MP3],
  wav: [WAVE],
  ogg: [OGG],
  flac: [FLAC],
  aac: [ADTS],
};
/** Los nombres que usa FFmpeg. */
const CODECS: Record<string, string> = { avc: 'h264' };
const MAX_IMAGE_BYTES = 100 * 1024 ** 2;
const TIMEOUT_MS = 60_000;
const FRAMES_MEASURED = 240;

/**
 * Análisis sin programas externos, para alojamientos donde no hay FFmpeg: recorre el archivo con el mismo
 * lector que usa el editor. Confirma formato, códecs, tamaño y duración, pero no decodifica la imagen.
 */
export function createDemuxProbe(): MediaProbe {
  return {
    inspect: (path, demuxer, image) =>
      image ? inspectImage(path) : withInput(path, demuxer, describe),
    measure: (path, demuxer) =>
      withInput(path, demuxer, async (input) => (await input.computeDuration()) || undefined),
  };
}

/** Un archivo dañado no es un fallo del servidor: devuelve `undefined`. */
async function withInput<T>(
  path: string,
  demuxer: string,
  read: (input: Input) => Promise<T | undefined>,
): Promise<T | undefined> {
  const formats = FORMATS[demuxer];
  if (!formats) return undefined;
  // Un disco averiado sí es un fallo, y se distingue antes de empezar.
  await (await open(path)).close();
  const input = new Input({ source: new FilePathSource(path), formats });
  // Un archivo hecho para no acabar nunca de leerse se da por dañado.
  const timer = setTimeout(() => input.dispose(), TIMEOUT_MS);
  try {
    return await read(input);
  } catch {
    return undefined;
  } finally {
    clearTimeout(timer);
    input.dispose();
  }
}

async function describe(input: Input): Promise<ProbeReport | undefined> {
  if (!(await input.canRead())) return undefined;
  const streams: ProbeStream[] = [];
  const common = { disposition: { attached_pic: 0 }, side_data_list: [] };
  const video = await input.getPrimaryVideoTrack();
  if (video) {
    const codec = (await video.getCodec()) ?? 'desconocido';
    const { averagePacketRate: rate } = await video.computePacketStats(FRAMES_MEASURED);
    streams.push({
      ...common,
      codec_type: 'video',
      codec_name: CODECS[codec] ?? codec,
      // Ya con el giro y la proporción de píxel aplicados.
      width: await video.getDisplayWidth(),
      height: await video.getDisplayHeight(),
      ...(Number.isFinite(rate) && { avg_frame_rate: `${rate}/1` }),
    });
  }
  const audio = await input.getPrimaryAudioTrack();
  if (audio) {
    streams.push({
      ...common,
      codec_type: 'audio',
      codec_name: ((await audio.getCodec()) ?? 'desconocido').replace('pcm-', 'pcm_'),
      channels: await audio.getNumberOfChannels(),
      sample_rate: await audio.getSampleRate(),
    });
  }
  const duration = await input.computeDuration();
  return { format: duration > 0 ? { duration } : {}, streams, frames: [] };
}

async function inspectImage(path: string): Promise<ProbeReport | undefined> {
  const file = await open(path);
  try {
    const { size } = await file.stat();
    if (size > MAX_IMAGE_BYTES) return undefined;
    const content = await file.readFile();
    const container = sniffContainer(content.subarray(0, 64));
    const found = container && readImageSize(content, container.contentType);
    if (!found) return undefined;
    const stream = {
      ...found,
      codec_type: 'video',
      disposition: { attached_pic: 0 },
      side_data_list: [],
    };
    return { format: {}, streams: [stream], frames: [{ ...found, side_data_list: [] }] };
  } finally {
    await file.close();
  }
}
