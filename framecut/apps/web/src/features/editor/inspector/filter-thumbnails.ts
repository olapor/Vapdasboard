import { FILTER_NAMES, filterLook, IDENTITY_TRANSFORM, neutralFraming } from '@framecut/core';
import type { ClipLayer, FilterName } from '@framecut/core';
import { createCompositor } from '@framecut/engine';
import type { LayerImage } from '@framecut/engine';

const WIDTH = 144;
const HEIGHT = 81;

export type FilterThumbnails = Record<FilterName, string>;

/**
 * La miniatura con cada filtro, dibujada por el mismo compositor que el monitor. El contexto gráfico
 * se cierra al terminar: el navegador admite pocos a la vez.
 */
export async function renderFilterThumbnails(url: string): Promise<FilterThumbnails> {
  const response = await fetch(url);
  const bitmap = await createImageBitmap(await response.blob(), {
    premultiplyAlpha: 'premultiply',
  });
  const image: LayerImage = {
    slot: url,
    version: url,
    width: bitmap.width,
    height: bitmap.height,
    rotation: 0,
    flip: false,
    straightAlpha: false,
    withSource: (upload) => upload(bitmap),
  };
  const canvas = new OffscreenCanvas(WIDTH, HEIGHT);
  const compositor = createCompositor(canvas);
  const copy = document.createElement('canvas');
  copy.width = WIDTH;
  copy.height = HEIGHT;
  const context = copy.getContext('2d');
  try {
    const pictures = FILTER_NAMES.map((filter) => {
      const layer: ClipLayer = {
        kind: 'clip',
        clipId: filter,
        source: { kind: 'image', assetId: url },
        transform: IDENTITY_TRANSFORM,
        framing: { ...neutralFraming(), fit: 'cover' },
        chroma: null,
        blend: 'normal',
        ...filterLook(filter, []),
      };
      const graph = { width: WIDTH, height: HEIGHT, background: '#000000', layers: [layer] };
      compositor.render(graph, () => image, 0);
      context?.drawImage(canvas, 0, 0);
      return [filter, copy.toDataURL('image/jpeg', 0.85)] as const;
    });
    return Object.fromEntries(pictures) as FilterThumbnails;
  } finally {
    compositor.dispose();
    bitmap.close();
  }
}
