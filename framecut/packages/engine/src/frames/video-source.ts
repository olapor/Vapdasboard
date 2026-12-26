import { EncodedPacketSink, VideoSampleSink } from 'mediabunny';
import type { VideoSample } from 'mediabunny';
import type { MediaLibrary } from './media-library';
import { asSourceError, SourceError } from './media-library';

/**
 * Los contenedores redondean las marcas de tiempo; WebM, a milisegundos. Sin este margen, la mitad de
 * los fotogramas se verían uno tarde.
 */
export const TIME_TOLERANCE = 0.001;

/** Lo que las cachés y las lecturas necesitan de un fotograma. Tiempos en segundos. */
export interface TimedFrame {
  readonly timestamp: number;
  readonly duration: number;
  close: () => void;
}

export interface FrameReader<Frame extends TimedFrame> {
  /** Fotogramas en orden, empezando por el visible en `time`. */
  read: (time: number) => AsyncIterator<Frame, unknown>;
  /** Instante del fotograma clave desde el que habría que decodificar para llegar a `time`. */
  keyframeAt: (time: number) => Promise<number | undefined>;
}

export async function openVideo(
  library: MediaLibrary,
  assetId: string,
): Promise<FrameReader<VideoSample>> {
  try {
    const track = await (await library.input(assetId)).getPrimaryVideoTrack();
    if (!track || !(await track.canDecode())) {
      throw new SourceError({ assetId, reason: 'unreadable' });
    }
    const samples = new VideoSampleSink(track);
    const packets = new EncodedPacketSink(track);
    const first = await track.getFirstTimestamp();
    return {
      // Antes del primer fotograma se muestra ese mismo: hay vídeos que no empiezan en cero.
      read: (time) => samples.samples(Math.max(first, time + TIME_TOLERANCE)),
      keyframeAt: async (time) =>
        (await packets.getKeyPacket(time, { metadataOnly: true }))?.timestamp,
    };
  } catch (error) {
    throw asSourceError(assetId, error);
  }
}
