import { CanvasSink, EncodedPacketSink } from 'mediabunny';
import { MediaError } from './media-error';
import { openMedia } from './open-media';

export interface FilmstripReader {
  /** Miniatura del fotograma clave anterior a un instante: es la única que cuesta un solo decodificado. */
  frameAt: (seconds: number) => Promise<ImageBitmap | null>;
  dispose: () => void;
}

/** Fotogramas pequeños de un vídeo para dibujarlos en la timeline. Pensado para un Worker. */
export async function createFilmstripReader(file: Blob, height: number): Promise<FilmstripReader> {
  const input = openMedia(file);
  try {
    const track = await input.getPrimaryVideoTrack();
    if (!track || !(await track.canDecode())) throw new MediaError('unsupported-file');
    const packets = new EncodedPacketSink(track);
    const canvases = new CanvasSink(track, { height });
    return {
      async frameAt(seconds) {
        const options = { metadataOnly: true };
        const packet =
          (await packets.getKeyPacket(seconds, options)) ??
          (await packets.getFirstKeyPacket(options));
        const frame = packet && (await canvases.getCanvas(packet.timestamp));
        return frame ? createImageBitmap(frame.canvas) : null;
      },
      dispose: () => input.dispose(),
    };
  } catch (error) {
    input.dispose();
    throw error;
  }
}
