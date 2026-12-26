import {
  audioSegments,
  exportFrameCount,
  exportSettingsSchema,
  FLICKS_PER_SECOND,
  frameDuration,
  framesToFlicks,
} from '@framecut/core';
import type { ExportSettings, ProjectDocument } from '@framecut/core';
import {
  Mp4OutputFormat,
  Output,
  Quality,
  StreamTarget,
  VideoSample,
  VideoSampleSource,
} from 'mediabunny';
import type { StreamTargetChunk } from 'mediabunny';
import { createAudioMixer } from '../audio/audio-mixer';
import { SourceError } from '../frames/media-library';
import type { LoadMedia, SourceProblem } from '../frames/media-library';
import { RenderError } from '../render/compositor';
import type { Gl } from '../render/gl';
import { createSceneRenderer } from '../render/scene-renderer';
import { cancelOutput, createAacEncoder } from './aac-encoder';
import { asExportError, ExportError } from './export-error';
import { createNv12Reader } from './nv12-reader';
import type { Nv12Picture, Nv12Reader } from './nv12-reader';
import { findVideoEncoding } from './video-encoding';

export type { StreamTargetChunk } from 'mediabunny';

export interface ExportMp4Options {
  document: ProjectDocument;
  settings: ExportSettings;
  load: LoadMedia;
  /**
   * Recibe el archivo por trozos con su posición, no siempre en orden: el índice, que va al
   * principio, se escribe al final. Se cierra solo si todo ha ido bien; si no, se aborta.
   */
  writable: WritableStream<StreamTargetChunk>;
  /** Tras cada fotograma compuesto y entregado al codificador. */
  onProgress?: (frames: number, total: number) => void;
}

/** Trozos en los que se escribe el archivo. Es lo más que espera en memoria, por dos. */
const CHUNK_BYTES = 4 * 1024 ** 2;
/** Tiempo que se da al sistema para devolver la tarjeta gráfica. */
const RESTORE_TIMEOUT = 10_000;
const MAX_REDRAWS = 3;
/** Fotogramas a la vez en la tarjeta gráfica. */
const IN_FLIGHT = 3;
const KEY_FRAME_SECONDS = 2;
/** Etiquetas del vídeo en alta definición, las que cualquier reproductor da por supuestas. */
const COLOR_SPACE = { primaries: 'bt709', transfer: 'bt709', matrix: 'bt709', fullRange: false };

/**
 * Exporta el proyecto a MP4 con H.264 y AAC. Compone con las mismas piezas que la vista previa.
 * Pensado para un Worker propio: cancelar es terminarlo. Todo fallo llega como `ExportError`.
 */
export async function exportMp4({ writable, ...options }: ExportMp4Options): Promise<void> {
  const writer = writable.getWriter();
  try {
    // Al cancelarse, el archivo cierra su destino, y eso daría por bueno un vídeo a medias.
    await writeMp4(options, new WritableStream({ write: (chunk) => writer.write(chunk) }));
    await writer.close();
  } catch (error) {
    await writer.abort(error).catch(() => undefined);
    throw asExportError(error);
  }
}

async function writeMp4(
  { document, load, onProgress, ...options }: Omit<ExportMp4Options, 'writable'>,
  writable: WritableStream<StreamTargetChunk>,
): Promise<void> {
  const settings = exportSettingsSchema.parse(options.settings);
  const { frameRate, videoBitrate, audioBitrate: bitrate } = settings;
  const { sampleRate } = document.settings;
  const total = exportFrameCount(document, settings);
  if (total === 0) throw new ExportError('empty');
  const encoding = await findVideoEncoding(settings);
  if (!encoding) throw new ExportError('unsupported-video');
  await checkSources(document, load);

  const release: (() => unknown)[] = [];
  try {
    const picture = createPicture(document, settings, total, load);
    release.push(picture.dispose);
    const sampleFlicks = FLICKS_PER_SECOND / sampleRate;
    // El sonido dura lo mismo que la imagen, aunque el último fotograma pase del final.
    const samples = Math.round(framesToFlicks(total, frameRate) / sampleFlicks);
    const audio = await createAacEncoder({ sampleRate, bitrate }, samples);
    release.push(audio.cancel);
    const mixer = createAudioMixer(load);
    release.push(mixer.dispose);

    const video = new VideoSampleSource({
      codec: 'avc',
      fullCodecString: encoding.codec,
      quality: new Quality({ bitrate: videoBitrate, bitrateMode: encoding.bitrateMode }),
      keyFrameInterval: KEY_FRAME_SECONDS,
      hardwareAcceleration: encoding.hardwareAcceleration,
    });
    const output = new Output({
      format: new Mp4OutputFormat({ fastStart: 'reserve' }),
      target: new StreamTarget(writable, { chunked: true, chunkSize: CHUNK_BYTES }),
    });
    release.push(() => cancelOutput(output));
    output.addVideoTrack(video, {
      frameRate: frameRate.num / frameRate.den,
      maximumPacketCount: total,
    });
    output.addAudioTrack(audio.source, { maximumPacketCount: audio.maximumPacketCount });
    await output.start();

    const segments = audioSegments(document);
    let mixed = 0;
    /** El sonido va por delante, de medio en medio segundo. */
    const mixUntil = async (time: number) => {
      while (mixed < samples && mixed * sampleFlicks <= time) {
        const count = Math.min(sampleRate / 2, samples - mixed);
        const { problems, ...block } = await mixer.mix(segments, sampleRate, mixed, count);
        failOn(problems);
        await audio.add(block);
        mixed += count;
      }
    };

    for (let frame = 0; frame < total; frame++) {
      await mixUntil(framesToFlicks(frame, frameRate));
      const sample = await picture.next();
      await video.add(sample);
      sample.close();
      onProgress?.(frame + 1, total);
    }
    video.close();
    await mixUntil(Infinity);
    await audio.finish();
    await output.finalize();
  } finally {
    for (const dispose of release.toReversed()) await dispose();
  }
}

/** Comprueba antes de empezar que están todos los archivos que se ven o se oyen. */
async function checkSources(document: ProjectDocument, load: LoadMedia): Promise<void> {
  const visible = document.tracks
    .filter((track) => !track.hidden && track.kind === 'video')
    .flatMap((track) => track.clips)
    .flatMap((clip) => (clip.kind === 'media' ? [clip.assetId] : []));
  const audible = audioSegments(document).map((segment) => segment.assetId);
  for (const assetId of new Set([...visible, ...audible])) {
    if (!(await load(assetId))) throw new SourceError({ assetId, reason: 'missing' });
  }
}

/** Una capa que no se puede leer detiene la exportación: nunca se deja fuera sin avisar. */
function failOn([problem]: readonly SourceProblem[]): void {
  if (problem) throw new SourceError(problem);
}

/** Un fotograma ya encargado a la tarjeta gráfica, o `undefined` si es idéntico al anterior. */
type Pending = (() => Promise<Nv12Picture>) | undefined;

/**
 * Compone el proyecto y entrega cada fotograma, en orden, listo para codificar. Va unos cuantos por
 * delante: mientras uno se lee, la tarjeta gráfica ya trabaja en los siguientes.
 */
function createPicture(
  document: ProjectDocument,
  settings: ExportSettings,
  total: number,
  load: LoadMedia,
) {
  const { width, height, frameRate } = settings;
  const canvas = new OffscreenCanvas(width, height);
  let reader: Nv12Reader | undefined;
  let onRestored: () => void = () => undefined;
  const renderer = createSceneRenderer({
    canvas,
    load,
    onRestored: () => {
      reader = undefined; // Sus texturas se han perdido con el contexto anterior.
      onRestored();
    },
  });
  // El mismo contexto que ya usa el compositor.
  const gl = canvas.getContext('webgl2') as Gl | null;
  // Si no le cabe, el navegador reduce el lienzo sin avisar.
  if (gl?.drawingBufferWidth !== width || gl.drawingBufferHeight !== height) {
    renderer.dispose();
    throw new ExportError('graphics-unavailable');
  }

  const restored = () =>
    new Promise<void>((resolve, reject) => {
      onRestored = resolve;
      setTimeout(() => reject(new ExportError('graphics-lost')), RESTORE_TIMEOUT);
    });

  const pending: Pending[] = [];
  /** Fotogramas ya entregados. Los siguientes `pending.length` están encargados. */
  let delivered = 0;
  let last: Nv12Picture | undefined;

  const order = async () => {
    const time = framesToFlicks(delivered + pending.length, frameRate);
    const { drawn, problems } = await renderer.renderChange(document, time);
    failOn(problems);
    if (!drawn) return pending.push(undefined);
    // Justo después de dibujar: el lienzo no conserva su contenido.
    reader ??= createNv12Reader(gl, width, height);
    return pending.push(reader.start());
  };

  const compose = async (): Promise<Nv12Picture> => {
    for (let attempt = 1; ; attempt++) {
      try {
        while (pending.length < IN_FLIGHT && delivered + pending.length < total) await order();
        const picture = (await pending[0]?.()) ?? last;
        if (!picture) throw new Error('El primer fotograma no se ha dibujado');
        pending.shift();
        return picture;
      } catch (error) {
        // Se vuelve a componer todo lo encargado: el codificador no ha recibido nada de ello.
        const lost = error instanceof RenderError && error.code === 'context-lost';
        if (!lost || attempt === MAX_REDRAWS) throw error;
        pending.length = 0;
        await restored();
      }
    }
  };

  return {
    dispose: renderer.dispose,
    async next(): Promise<VideoSample> {
      last = await compose();
      const time = framesToFlicks(delivered++, frameRate);
      return new VideoSample(last.data, {
        format: 'NV12',
        codedWidth: width,
        codedHeight: height,
        layout: last.layout,
        colorSpace: COLOR_SPACE as VideoColorSpaceInit,
        timestamp: time / FLICKS_PER_SECOND,
        duration: frameDuration(frameRate) / FLICKS_PER_SECOND,
      });
    },
  };
}
