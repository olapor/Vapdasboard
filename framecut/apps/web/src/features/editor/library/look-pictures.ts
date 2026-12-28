import {
  effectTypeSchema,
  FILTER_NAMES,
  filterLook,
  IDENTITY_TRANSFORM,
  neutralFraming,
  transitionTypeSchema,
} from '@framecut/core';
import type { ClipLayer, EffectType, FilterName, FrameLayer, TransitionType } from '@framecut/core';
import { createCompositor } from '@framecut/engine';
import type { LayerImage } from '@framecut/engine';

const WIDTH = 192;
const HEIGHT = 108;
/** Más que al ponerlo: en una miniatura, un efecto a media intensidad casi no se distingue. */
const PICTURE_AMOUNT = 0.9;
/** Fotogramas de la muestra de una transición, en una sola tira. */
export const STRIP_FRAMES = 12;

type Pictures<Name extends string> = Record<Name, string>;

/**
 * Dibuja las muestras con el mismo compositor que el monitor: lo que se ve es lo que se obtiene. El
 * contexto gráfico se cierra al terminar, porque el navegador admite pocos a la vez.
 */
async function drawPictures<Name extends string>(
  sources: Record<string, ImageBitmap>,
  names: readonly Name[],
  framesOf: (name: Name) => FrameLayer[],
): Promise<Pictures<Name>> {
  const canvas = new OffscreenCanvas(WIDTH, HEIGHT);
  const compositor = createCompositor(canvas);
  const images = new Map(
    Object.entries(sources).map(([id, bitmap]) => [id, layerImage(id, bitmap)] as const),
  );
  try {
    const pictures: [Name, string][] = [];
    for (const name of names) {
      const frames = framesOf(name);
      const strip = document.createElement('canvas');
      strip.width = WIDTH * frames.length;
      strip.height = HEIGHT;
      const context = strip.getContext('2d');
      frames.forEach((layer, index) => {
        compositor.render(
          { width: WIDTH, height: HEIGHT, background: '#000000', layers: [layer] },
          ({ source }) => (source.kind === 'text' ? undefined : images.get(source.assetId)),
          0,
        );
        context?.drawImage(canvas, index * WIDTH, 0);
      });
      pictures.push([name, strip.toDataURL('image/jpeg', 0.82)]);
      // Entre una y otra, el editor sigue respondiendo.
      await new Promise((resolve) => setTimeout(resolve));
    }
    return Object.fromEntries(pictures) as Pictures<Name>;
  } finally {
    compositor.dispose();
    for (const bitmap of Object.values(sources)) bitmap.close();
  }
}

const layerImage = (id: string, bitmap: ImageBitmap): LayerImage => ({
  slot: id,
  version: id,
  width: bitmap.width,
  height: bitmap.height,
  rotation: 0,
  flip: false,
  straightAlpha: false,
  withSource: (upload) => upload(bitmap),
});

const layer = (assetId: string, look: Partial<ClipLayer> = {}): ClipLayer => ({
  kind: 'clip',
  clipId: assetId,
  source: { kind: 'image', assetId },
  transform: IDENTITY_TRANSFORM,
  framing: { ...neutralFraming(), fit: 'cover' },
  chroma: null,
  blend: 'normal',
  ...filterLook(null, []),
  ...look,
});

/** La imagen del clip o, si no hay ninguna, un paisaje de muestra. */
const bitmapOf = async (url: string) =>
  url === ''
    ? sampleScene('day')
    : createImageBitmap(await (await fetch(url)).blob(), { premultiplyAlpha: 'premultiply' });

const filterPictures = async (url: string): Promise<Pictures<FilterName>> =>
  drawPictures({ clip: await bitmapOf(url) }, FILTER_NAMES, (filter) => [
    layer('clip', filterLook(filter, [])),
  ]);

const effectPictures = async (url: string): Promise<Pictures<EffectType>> =>
  drawPictures({ clip: await bitmapOf(url) }, effectTypeSchema.options, (type) => [
    layer('clip', {
      effects: [{ type, amount: PICTURE_AMOUNT }],
      // El fondo desenfocado solo se nota si la imagen no llena el cuadro.
      ...(type === 'backdrop' && { transform: { ...IDENTITY_TRANSFORM, scale: 0.62 } }),
    }),
  ]);

const transitionPictures = async (): Promise<Pictures<TransitionType>> =>
  drawPictures(
    { from: sampleScene('day'), to: sampleScene('night') },
    transitionTypeSchema.options,
    (type) =>
      Array.from({ length: STRIP_FRAMES }, (_, index) => ({
        kind: 'transition' as const,
        type,
        progress: index / (STRIP_FRAMES - 1),
        from: layer('from'),
        to: layer('to'),
      })),
  );

/** Un paisaje sencillo con luces, sombras y varios colores, para que cada ajuste se note. */
function sampleScene(time: 'day' | 'night'): ImageBitmap {
  const night = time === 'night';
  const canvas = new OffscreenCanvas(WIDTH * 2, HEIGHT * 2);
  const context = canvas.getContext('2d');
  if (!context) throw new Error('Sin lienzo 2D');
  context.scale(2, 2);
  const sky = context.createLinearGradient(0, 0, 0, HEIGHT);
  sky.addColorStop(0, night ? '#1b1f5e' : '#3f8fd8');
  sky.addColorStop(1, night ? '#b0508c' : '#ffd9a0');
  context.fillStyle = sky;
  context.fillRect(0, 0, WIDTH, HEIGHT);
  context.fillStyle = night ? '#f4f0d8' : '#fff3c4';
  context.beginPath();
  context.arc(night ? 52 : 138, 34, 14, 0, Math.PI * 2);
  context.fill();
  const hill = (color: string, points: readonly number[]) => {
    context.fillStyle = color;
    context.beginPath();
    context.moveTo(0, HEIGHT);
    points.forEach((y, index) => context.lineTo((index * WIDTH) / (points.length - 1), y));
    context.lineTo(WIDTH, HEIGHT);
    context.fill();
  };
  hill(night ? '#4a3a7c' : '#6a9a86', [70, 48, 66, 40, 62, 52, 74]);
  hill(night ? '#2a2450' : '#3f7a4f', [84, 76, 62, 78, 72, 58, 70]);
  hill(night ? '#15122e' : '#d2683c', [98, 94, 86, 92, 98, 88, 82]);
  return canvas.transferToImageBitmap();
}

/** Se dibujan una vez por imagen. Sin WebGL 2 no hay muestras y se elige por el nombre. */
function remembered<T>(draw: (url: string) => Promise<T>): (url: string) => Promise<T | undefined> {
  const cache = new Map<string, Promise<T | undefined>>();
  return (url) => {
    const existing = cache.get(url);
    if (existing) return existing;
    const drawing = draw(url).catch(() => undefined);
    cache.set(url, drawing);
    return drawing;
  };
}

export const loadFilterPictures = remembered(filterPictures);
export const loadEffectPictures = remembered(effectPictures);
export const loadTransitionPictures = remembered(transitionPictures);
