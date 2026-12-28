import { MAX_IMAGE_BYTES } from './types';

const MAX_WIDTH = 480;
/** Alto de una miniatura vertical 9:16 de ese ancho. */
const MAX_HEIGHT = 854;
const QUALITIES = [0.85, 0.75, 0.65, 0.5, 0.35];

const PREFIX = 'data:image/jpeg;base64,';
export const previewOf = (base64: string) => PREFIX + base64;

/**
 * Reduce una imagen y la vuelve a codificar como JPEG, en base64. Al pasar por el lienzo se quedan fuera
 * la ubicación y el resto de datos que las cámaras guardan en la foto. `undefined` si no se puede leer.
 */
export async function shrinkImage(file: Blob): Promise<string | undefined> {
  let bitmap: ImageBitmap;
  try {
    bitmap = await createImageBitmap(file, { imageOrientation: 'from-image' });
  } catch {
    return undefined;
  }
  try {
    const scale = Math.min(1, MAX_WIDTH / bitmap.width, MAX_HEIGHT / bitmap.height);
    const canvas = document.createElement('canvas');
    canvas.width = Math.max(1, Math.round(bitmap.width * scale));
    canvas.height = Math.max(1, Math.round(bitmap.height * scale));
    const context = canvas.getContext('2d');
    if (!context) return undefined;
    // JPEG no tiene transparencia: sin fondo saldría negra.
    context.fillStyle = '#fff';
    context.fillRect(0, 0, canvas.width, canvas.height);
    context.imageSmoothingQuality = 'high';
    context.drawImage(bitmap, 0, 0, canvas.width, canvas.height);
    for (const quality of QUALITIES) {
      const url = canvas.toDataURL('image/jpeg', quality);
      if (!url.startsWith(PREFIX)) return undefined;
      const base64 = url.slice(PREFIX.length);
      if ((base64.length * 3) / 4 <= MAX_IMAGE_BYTES) return base64;
    }
    return undefined;
  } finally {
    bitmap.close();
  }
}
