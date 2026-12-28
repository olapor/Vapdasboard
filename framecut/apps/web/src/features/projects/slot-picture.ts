import type { Asset } from '@framecut/core';
import type { MediaStore } from '@/data';

/** Dos colores por hueco, para distinguirlos de un vistazo en la timeline. */
const COLORS = [
  ['#2b3d52', '#4f7fb0'],
  ['#4a2f52', '#a3679f'],
  ['#1f4a40', '#4fa38a'],
  ['#5a3a22', '#c4823f'],
  ['#3a3466', '#7a70d0'],
] as const;
const THUMBNAIL = 320;

/** Imagen que ocupa el sitio de un vídeo hasta que el usuario pone el suyo. */
export async function createSlot(
  number: number,
  name: string,
  { width, height }: { width: number; height: number },
  mediaStore: MediaStore,
): Promise<Asset> {
  await document.fonts.load("800 96px 'Archivo Variable'").catch(() => []);
  const draw = (scale: number) => {
    const canvas = new OffscreenCanvas(Math.round(width * scale), Math.round(height * scale));
    const context = canvas.getContext('2d');
    if (!context) throw new Error('Sin lienzo 2D');
    context.scale(scale, scale);
    const [dark, light] = COLORS[(number - 1) % COLORS.length] ?? COLORS[0];
    const gradient = context.createLinearGradient(0, 0, width, height);
    gradient.addColorStop(0, light);
    gradient.addColorStop(1, dark);
    context.fillStyle = gradient;
    context.fillRect(0, 0, width, height);
    const unit = Math.min(width, height);
    context.fillStyle = 'rgb(255 255 255 / 0.22)';
    context.font = `800 ${unit * 0.62}px 'Archivo Variable', sans-serif`;
    context.textAlign = 'center';
    context.textBaseline = 'middle';
    context.fillText(String(number), width / 2, height / 2);
    return canvas.convertToBlob({ type: 'image/jpeg', quality: 0.9 });
  };
  const file = new File([await draw(1)], `${name}.jpg`, { type: 'image/jpeg' });
  const thumbnail = await draw(THUMBNAIL / Math.max(width, height));
  const id = crypto.randomUUID();
  await mediaStore.put({ id, file, thumbnail, peaks: null });
  return {
    kind: 'image',
    id,
    name,
    bytes: file.size,
    width,
    height,
    element: { kind: 'slot', number },
  };
}
