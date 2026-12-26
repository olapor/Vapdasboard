import { secondsToFlicks } from '@framecut/core';
import type { Asset, AudioInfo } from '@framecut/core';
import { sniffContainer } from './container';
import type { Container } from './container';
import type { MediaProbe, MediaSource, ProbeReport, ProbeStream } from './probe';

/** Los del editor en el dispositivo (`packages/engine/src/limits.ts`). */
const MAX_SIDE = 16_384;
/** Un archivo real tiene unas pocas pistas. Miles solo sirven para agotar memoria. */
const MAX_STREAMS = 64;
const MAX_CHANNELS = 64;

const VIDEO_CODECS = new Set(['h264', 'hevc', 'vp8', 'vp9', 'av1']);
const AUDIO_CODECS = /^(aac|mp3|opus|vorbis|flac|pcm_\w+)$/;

export type RejectionReason =
  | 'size-mismatch'
  | 'unsupported-format'
  | 'unsupported-codec'
  | 'damaged'
  | 'too-long'
  | 'too-large';

type DistributiveOmit<T, K extends PropertyKey> = T extends unknown ? Omit<T, K> : never;

/** Lo que el servidor ha comprobado, con la misma forma que el recurso del documento. */
export type VerifiedMedia = DistributiveOmit<Asset, 'id' | 'name'>;

export type ValidationResult =
  { ok: true; contentType: string; media: VerifiedMedia } | { ok: false; reason: RejectionReason };

export interface CandidateFile extends MediaSource {
  expectedBytes: number;
  maxSeconds: number;
}

const HEAD_BYTES = 64;

const reject = (reason: RejectionReason): ValidationResult => ({ ok: false, reason });

export async function validateMedia(
  file: CandidateFile,
  probe: MediaProbe,
): Promise<ValidationResult> {
  if (file.bytes !== file.expectedBytes) return reject('size-mismatch');
  const head = await file.read(0, Math.min(HEAD_BYTES, file.bytes));
  const container = sniffContainer(head);
  if (!container) return reject('unsupported-format');
  const report = await probe.inspect(file, container.demuxer, container.image);
  if (!report || report.streams.length === 0 || report.streams.length > MAX_STREAMS) {
    return reject('damaged');
  }
  return container.image
    ? describeImage(file, container, report)
    : describeTimed(file, container, report, probe);
}

function describeImage(
  file: CandidateFile,
  { contentType }: Container,
  report: ProbeReport,
): ValidationResult {
  // Sin fotograma, la imagen tiene cabecera pero no se puede decodificar.
  const size = displaySize(report.frames.find((frame) => frame.width));
  if (!size) return reject('damaged');
  if (Math.max(size.width, size.height) > MAX_SIDE) return reject('too-large');
  return { ok: true, contentType, media: { kind: 'image', bytes: file.bytes, ...size } };
}

async function describeTimed(
  file: CandidateFile,
  { contentType, demuxer }: Container,
  report: ProbeReport,
  probe: MediaProbe,
): Promise<ValidationResult> {
  const video = report.streams.find(
    (stream) => stream.codec_type === 'video' && stream.disposition.attached_pic === 0,
  );
  const audioStream = report.streams.find((stream) => stream.codec_type === 'audio');
  if (!video && !audioStream) return reject('unsupported-format');
  if (video && !VIDEO_CODECS.has(video.codec_name ?? '')) return reject('unsupported-codec');
  const audio = audioStream ? describeAudio(audioStream) : null;
  if (!video && !audio) return reject('unsupported-codec');

  // Lo que graba un navegador suele llegar sin duración escrita.
  const seconds = report.format.duration ?? (await probe.measure(file, demuxer));
  if (seconds === undefined || !(seconds > 0)) return reject('damaged');
  if (seconds > file.maxSeconds) return reject('too-long');
  const common = { bytes: file.bytes, duration: Math.max(1, secondsToFlicks(seconds)) };

  if (!video) {
    if (!audio) return reject('unsupported-codec');
    const type = contentType.replace('video/', 'audio/').replace('quicktime', 'mp4');
    return { ok: true, contentType: type, media: { ...common, kind: 'audio', audio } };
  }
  const size = displaySize(video);
  if (!size) return reject('damaged');
  if (Math.max(size.width, size.height) > MAX_SIDE) return reject('too-large');
  return {
    ok: true,
    contentType,
    media: {
      ...common,
      ...size,
      kind: 'video',
      averageFrameRate: ratio(video.avg_frame_rate, '/') ?? 1,
      videoCodec: video.codec_name ?? '',
      audio,
    },
  };
}

function describeAudio(stream: ProbeStream): AudioInfo | null {
  const { codec_name: codec = '', channels = 0, sample_rate: sampleRate = 0 } = stream;
  const usable =
    AUDIO_CODECS.test(codec) && channels > 0 && channels <= MAX_CHANNELS && sampleRate > 0;
  return usable ? { codec, channels, sampleRate } : null;
}

/** Tamaño tal como se ve: con la proporción de píxel y el giro aplicados. */
function displaySize(
  stream: Partial<
    Pick<ProbeStream, 'width' | 'height' | 'sample_aspect_ratio' | 'side_data_list'>
  > = {},
) {
  if (!stream.width || !stream.height) return undefined;
  const width = Math.max(
    1,
    Math.round(stream.width * (ratio(stream.sample_aspect_ratio, ':') ?? 1)),
  );
  const { height } = stream;
  const rotation =
    stream.side_data_list?.find((data) => data.rotation !== undefined)?.rotation ?? 0;
  return Math.abs(rotation) % 180 === 90 ? { width: height, height: width } : { width, height };
}

function ratio(text: string | undefined, separator: string): number | undefined {
  const [numerator = 0, denominator = 0] = (text ?? '').split(separator).map(Number);
  return numerator > 0 && denominator > 0 ? numerator / denominator : undefined;
}
