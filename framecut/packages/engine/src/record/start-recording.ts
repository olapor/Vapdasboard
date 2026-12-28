import {
  BufferTarget,
  getFirstEncodableAudioCodec,
  getFirstEncodableVideoCodec,
  MediaStreamAudioTrackSource,
  MediaStreamVideoTrackSource,
  MkvOutputFormat,
  Mp4OutputFormat,
  Output,
  QUALITY_HIGH,
  StreamTarget,
  WavOutputFormat,
  WebMOutputFormat,
} from 'mediabunny';
import type { AudioCodec, OutputFormat, StreamTargetChunk, VideoCodec } from 'mediabunny';
import type { Size } from '../render/geometry';
import { recordingSize } from './recording-size';

/** El navegador no puede codificar vídeo aquí. El sonido siempre se puede guardar, aunque sea sin comprimir. */
export class RecordingUnsupportedError extends Error {
  override name = 'RecordingUnsupportedError';
}

export interface RecordingOptions {
  /** `size` es el de la imagen ya girada: en un móvil, los ajustes de la pista pueden dar el del sensor. */
  video?: { track: MediaStreamTrack; size: Size };
  audio?: MediaStreamTrack;
  /** Dónde escribir. Sin ella, se guarda en memoria y lo entrega `finish`. */
  open?: (extension: string) => Promise<WritableStream<StreamTargetChunk>>;
}

export interface Recording {
  extension: string;
  mimeType: string;
  /** Bytes escritos hasta ahora. */
  bytes: () => number;
  /** Se resuelve con la causa si deja de poder grabar. Lo grabado hasta entonces se puede terminar. */
  failed: Promise<unknown>;
  /** Cierra el archivo, con su duración y su índice. */
  finish: () => Promise<Blob | undefined>;
  cancel: () => Promise<void>;
}

const FRAME_RATE = 30;
/** Un fotograma clave por segundo: al editar se salta de un sitio a otro sin parar. */
const KEY_FRAME_SECONDS = 1;

interface Format {
  output: OutputFormat;
  extension: string;
  videoCodec?: VideoCodec;
  audioCodec?: AudioCodec;
}

/** Lo más compatible que este dispositivo sepa codificar. */
async function chooseFormat(size: Size | undefined, withAudio: boolean): Promise<Format> {
  const audio = async (codecs: AudioCodec[]) =>
    withAudio ? ((await getFirstEncodableAudioCodec(codecs)) ?? 'pcm-s16') : undefined;
  if (!size) {
    const audioCodec = await audio(['aac', 'opus']);
    if (audioCodec === 'aac') {
      return { output: new Mp4OutputFormat({ fastStart: false }), extension: 'm4a', audioCodec };
    }
    return audioCodec === 'opus'
      ? { output: new WebMOutputFormat(), extension: 'webm', audioCodec }
      : { output: new WavOutputFormat(), extension: 'wav', audioCodec: 'pcm-s16' };
  }
  const videoCodec = await getFirstEncodableVideoCodec(['avc', 'vp9', 'vp8'], {
    ...size,
    frameRate: FRAME_RATE,
    quality: QUALITY_HIGH,
  });
  if (!videoCodec) throw new RecordingUnsupportedError();
  if (videoCodec === 'avc') {
    const audioCodec = await audio(['aac', 'opus']);
    return {
      output: new Mp4OutputFormat({ fastStart: false }),
      extension: 'mp4',
      videoCodec,
      ...(audioCodec && { audioCodec }),
    };
  }
  const audioCodec = await audio(['opus']);
  const plain = audioCodec === 'pcm-s16'; // WebM no admite sonido sin comprimir.
  return {
    output: plain ? new MkvOutputFormat() : new WebMOutputFormat(),
    extension: plain ? 'mkv' : 'webm',
    videoCodec,
    ...(audioCodec && { audioCodec }),
  };
}

/**
 * Graba pistas en directo en un archivo normal, con duración, índice y fotogramas clave seguidos.
 * MediaRecorder no garantiza ninguna de las tres cosas, y sin ellas no se puede montar con fluidez.
 * No detiene las pistas: son de quien las abrió.
 */
export async function startRecording({ video, audio, open }: RecordingOptions): Promise<Recording> {
  const size = video && recordingSize(video.size);
  const format = await chooseFormat(size, !!audio);
  let bytes = 0;
  const target = open
    ? new StreamTarget(await open(format.extension), { chunked: true })
    : new BufferTarget();
  target.on('write', ({ end }) => {
    bytes = Math.max(bytes, end);
  });
  const output = new Output({ format: format.output, target });

  const failures: Promise<void>[] = [];
  if (video && size && format.videoCodec) {
    const source = new MediaStreamVideoTrackSource(
      video.track as MediaStreamVideoTrack,
      {
        codec: format.videoCodec,
        quality: QUALITY_HIGH,
        keyFrameInterval: KEY_FRAME_SECONDS,
        // Al girar el móvil o cambiar el tamaño de la ventana compartida, la imagen se encaja.
        sizeChangeBehavior: 'contain',
        transform: { ...size, alpha: 'discard' },
        latencyMode: 'realtime',
      },
      { frameRate: FRAME_RATE },
    );
    failures.push(source.errorPromise);
    output.addVideoTrack(source, { frameRate: FRAME_RATE });
  }
  if (audio && format.audioCodec) {
    const source = new MediaStreamAudioTrackSource(audio as MediaStreamAudioTrack, {
      codec: format.audioCodec,
      quality: QUALITY_HIGH,
    });
    failures.push(source.errorPromise);
    output.addAudioTrack(source);
  }
  const mimeType = format.output.mimeType;
  try {
    await output.start();
  } catch (error) {
    await output.cancel().catch(() => undefined);
    throw error;
  }
  return {
    extension: format.extension,
    mimeType,
    bytes: () => bytes,
    // `errorPromise` no se resuelve nunca: solo puede fallar.
    failed: Promise.race(failures).then(
      () => undefined,
      (error: unknown) => error ?? new Error('Grabación interrumpida'),
    ),
    async finish() {
      await output.finalize();
      return target instanceof BufferTarget && target.buffer
        ? new Blob([target.buffer], { type: mimeType })
        : undefined;
    },
    cancel: () => output.cancel(),
  };
}
