import type { VideoSample } from 'mediabunny';
import { LruCache } from '../lru-cache';
import type { LayerImage, RawPixels } from '../render/compositor';

/**
 * Prepara fotogramas para el compositor. Con tarjeta gráfica se entregan tal cual, sin copiarlos.
 * Sin ella, subir un `VideoFrame` cuesta el triple que convertirlo antes a RGBA, con idénticos píxeles.
 */
export function createVideoImages(convert: boolean) {
  /** Una conversión por textura: su memoria se reaprovecha en el fotograma siguiente. */
  const converted = new LruCache<{ version: string; pixels: RawPixels }>(8);
  let enabled = convert;

  const toPixels = async (
    slot: string,
    version: string,
    frame: VideoSample,
  ): Promise<RawPixels | undefined> => {
    const known = converted.get(slot);
    if (known?.version === version) return known.pixels;
    const source = frame.toVideoFrame();
    try {
      const { width, height } = source.visibleRect ?? frame.visibleRect;
      const bytes = width * height * 4;
      const data = known?.pixels.data.length === bytes ? known.pixels.data : new Uint8Array(bytes);
      await source.copyTo(data, { format: 'RGBA', colorSpace: 'srgb' });
      const pixels = { width, height, data };
      converted.set(slot, { version, pixels });
      return pixels;
    } catch {
      enabled = false; // El navegador no sabe convertirlo: se usa la vía directa.
      return undefined;
    } finally {
      source.close();
    }
  };

  /** `frame` debe seguir abierto hasta que se haya dibujado. */
  return async (clipId: string, assetId: string, frame: VideoSample): Promise<LayerImage> => {
    const slot = `video:${clipId}`;
    const version = `${assetId}@${frame.timestamp}`;
    const pixels = enabled ? await toPixels(slot, version, frame) : undefined;
    return {
      slot,
      version,
      width: frame.displayWidth,
      height: frame.displayHeight,
      rotation: frame.rotation,
      flip: frame.flip,
      straightAlpha: frame.hasAlpha === true,
      withSource(use) {
        if (pixels) return use(pixels);
        const source = frame.toVideoFrame();
        try {
          use(source);
        } finally {
          source.close();
        }
      },
    };
  };
}
