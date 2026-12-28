import { CanvasSink } from 'mediabunny';
import { MediaError } from './media-error';
import { openMedia } from './open-media';

/** El fotograma que se ve en un instante, a tamaño completo y en PNG. */
export async function grabFrame(file: Blob, seconds: number): Promise<Blob> {
  const input = openMedia(file);
  try {
    const track = await input.getPrimaryVideoTrack();
    if (!track || !(await track.canDecode())) throw new MediaError('unsupported-file');
    const sink = new CanvasSink(track);
    // Antes del primer fotograma no hay ninguno: se toma ese.
    const frame =
      (await sink.getCanvas(seconds)) ?? (await sink.getCanvas(await track.getFirstTimestamp()));
    if (!(frame?.canvas instanceof OffscreenCanvas)) throw new MediaError('damaged');
    return await frame.canvas.convertToBlob({ type: 'image/png' });
  } finally {
    input.dispose();
  }
}
