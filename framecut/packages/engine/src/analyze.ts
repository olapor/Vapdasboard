import { AudioSampleSink, CanvasSink } from 'mediabunny';
import type { InputAudioTrack, InputVideoTrack } from 'mediabunny';
import { secondsToFlicks } from '@framecut/core';
import type { Asset, AudioInfo } from '@framecut/core';
import { sniffImageType } from './image-type';
import { MAX_DURATION_SECONDS, MAX_FILE_BYTES, MAX_IMAGE_SIDE } from './limits';
import { MediaError } from './media-error';
import { openMedia } from './open-media';
import { PeakAccumulator } from './peaks';

const THUMBNAIL_SIZE = 320;

type DistributiveOmit<T, K extends PropertyKey> = T extends unknown ? Omit<T, K> : never;

export interface MediaAnalysis {
  /** Todo lo que se sabe del archivo, a falta de la identidad que le asigne el proyecto. */
  asset: DistributiveOmit<Asset, 'id'>;
  thumbnail: Blob | null;
  peaks: Uint8Array | null;
  /** Códec de audio que no se puede decodificar: el vídeo se importa sin sonido. */
  droppedAudioCodec: string | null;
}

/** Comprueba y describe un archivo. Pensado para ejecutarse en un Worker. */
export async function analyzeMedia(
  file: File,
  onProgress: (fraction: number) => void = () => undefined,
): Promise<MediaAnalysis> {
  if (file.size > MAX_FILE_BYTES) throw new MediaError('too-large');
  const head = new Uint8Array(await file.slice(0, 16).arrayBuffer());
  const imageType = sniffImageType(head);
  return imageType ? analyzeImage(file, imageType) : analyzeTimed(file, onProgress);
}

async function analyzeImage(file: File, type: string): Promise<MediaAnalysis> {
  const bitmap = await createImageBitmap(file, { imageOrientation: 'from-image' }).catch(() => {
    if (type === 'image/heic' || type === 'image/avif') {
      throw new MediaError('unsupported-codec', type === 'image/heic' ? 'HEIC' : 'AVIF');
    }
    throw new MediaError('damaged');
  });
  try {
    const { width, height } = bitmap;
    if (Math.max(width, height) > MAX_IMAGE_SIDE) throw new MediaError('too-large');
    const scale = Math.min(1, THUMBNAIL_SIZE / Math.max(width, height));
    const canvas = new OffscreenCanvas(
      Math.max(1, Math.round(width * scale)),
      Math.max(1, Math.round(height * scale)),
    );
    canvas.getContext('2d')?.drawImage(bitmap, 0, 0, canvas.width, canvas.height);
    return {
      asset: { kind: 'image', name: file.name, bytes: file.size, width, height },
      // WebP conserva la transparencia; donde no exista, el navegador recurre a PNG.
      thumbnail: await canvas.convertToBlob({ type: 'image/webp', quality: 0.8 }),
      peaks: null,
      droppedAudioCodec: null,
    };
  } finally {
    bitmap.close();
  }
}

async function analyzeTimed(
  file: File,
  onProgress: (fraction: number) => void,
): Promise<MediaAnalysis> {
  const input = openMedia(file);
  try {
    if (!(await input.canRead())) throw new MediaError('unsupported-file');
    const video = await input.getPrimaryVideoTrack();
    const audioTrack = await input.getPrimaryAudioTrack();
    if (!video && !audioTrack) throw new MediaError('unsupported-file');

    if (video && !(await video.canDecode())) {
      throw new MediaError('unsupported-codec', codecName(await video.getCodec()));
    }
    const audioDecodable = audioTrack ? await audioTrack.canDecode() : false;
    const audioCodec = audioTrack ? codecName(await audioTrack.getCodec()) : null;
    if (!video && !audioDecodable) {
      throw new MediaError('unsupported-codec', audioCodec ?? '');
    }
    const audio = audioDecodable ? audioTrack : null;

    const tracks = [video, audio].filter((track) => track !== null);
    const seconds = await input.computeDuration(tracks);
    if (!(seconds > 0)) throw new MediaError('damaged');
    if (seconds > MAX_DURATION_SECONDS) throw new MediaError('too-long');

    const common = {
      name: file.name,
      bytes: file.size,
      duration: secondsToFlicks(seconds),
    };
    const thumbnail = video ? await videoThumbnail(video, seconds) : null;
    const peaks = audio ? await audioPeaks(audio, seconds, onProgress) : null;
    const audioInfo = audio ? await describeAudio(audio) : null;

    if (video) {
      const stats = await video.computePacketStats(240);
      return {
        asset: {
          ...common,
          kind: 'video',
          width: await video.getDisplayWidth(),
          height: await video.getDisplayHeight(),
          averageFrameRate: Number.isFinite(stats.averagePacketRate) ? stats.averagePacketRate : 1,
          videoCodec: codecName(await video.getCodec()),
          audio: audioInfo,
        },
        thumbnail,
        peaks,
        droppedAudioCodec: audioTrack && !audio ? audioCodec : null,
      };
    }
    if (!audioInfo) throw new MediaError('damaged');
    return {
      asset: { ...common, kind: 'audio', audio: audioInfo },
      thumbnail: null,
      peaks,
      droppedAudioCodec: null,
    };
  } catch (error) {
    if (error instanceof MediaError) throw error;
    console.error(error);
    throw new MediaError('damaged');
  } finally {
    input.dispose();
  }
}

async function videoThumbnail(track: InputVideoTrack, seconds: number): Promise<Blob> {
  const width = await track.getDisplayWidth();
  const height = await track.getDisplayHeight();
  const scale = Math.min(1, THUMBNAIL_SIZE / Math.max(width, height));
  const sink = new CanvasSink(track, { width: Math.max(1, Math.round(width * scale)) });
  // El primer fotograma suele ser negro.
  const frame =
    (await sink.getCanvas(Math.min(1, seconds / 3))) ??
    (await sink.getCanvas(await track.getFirstTimestamp()));
  // Decodificarlo es además la prueba de que el vídeo se puede leer de verdad.
  if (!(frame?.canvas instanceof OffscreenCanvas)) throw new MediaError('damaged');
  return frame.canvas.convertToBlob({ type: 'image/jpeg', quality: 0.8 });
}

async function audioPeaks(
  track: InputAudioTrack,
  seconds: number,
  onProgress: (fraction: number) => void,
): Promise<Uint8Array> {
  const peaks = new PeakAccumulator(seconds);
  let reported = 0;
  for await (const sample of new AudioSampleSink(track).samples()) {
    for (let channel = 0; channel < sample.numberOfChannels; channel++) {
      const data = new Float32Array(sample.numberOfFrames);
      sample.copyTo(data, { planeIndex: channel, format: 'f32-planar' });
      peaks.add(data, sample.timestamp, sample.sampleRate);
    }
    const fraction = Math.min(1, (sample.timestamp + sample.duration) / seconds);
    sample.close();
    if (fraction - reported >= 0.01) {
      reported = fraction;
      onProgress(fraction);
    }
  }
  return peaks.finish();
}

async function describeAudio(track: InputAudioTrack): Promise<AudioInfo> {
  return {
    codec: codecName(await track.getCodec()),
    channels: await track.getNumberOfChannels(),
    sampleRate: await track.getSampleRate(),
  };
}

const CODEC_NAMES: Record<string, string> = {
  avc: 'H.264',
  hevc: 'HEVC (H.265)',
  vp8: 'VP8',
  vp9: 'VP9',
  av1: 'AV1',
  aac: 'AAC',
  opus: 'Opus',
  mp3: 'MP3',
  vorbis: 'Vorbis',
  flac: 'FLAC',
};

function codecName(codec: string | null): string {
  if (!codec) return '?';
  return CODEC_NAMES[codec] ?? codec.toUpperCase();
}
