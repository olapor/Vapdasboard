import { CanvasSink } from 'mediabunny';
import { MediaError } from './media-error';
import { openMedia } from './open-media';

/**
 * Los fotogramas de esos instantes, en segundos y en orden, reducidos a `width` de ancho. El lienzo se
 * reutiliza: hay que leerlo antes de pedir el siguiente.
 */
export async function* sampleFrames(
  file: Blob,
  times: readonly number[],
  width: number,
): AsyncGenerator<{ time: number; canvas: OffscreenCanvas }> {
  const input = openMedia(file);
  try {
    const track = await input.getPrimaryVideoTrack();
    if (!track || !(await track.canDecode())) throw new MediaError('unsupported-file');
    const sink = new CanvasSink(track, { width, poolSize: 1 });
    let index = 0;
    for await (const frame of sink.canvasesAtTimestamps(times)) {
      const time = times[index++] ?? 0;
      if (frame?.canvas instanceof OffscreenCanvas) yield { time, canvas: frame.canvas };
    }
  } finally {
    input.dispose();
  }
}
