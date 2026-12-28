import { gifFrameCount, gifFrameTime, gifSettingsSchema } from '@framecut/core';
import type { GifSettings, ProjectDocument } from '@framecut/core';
import type { StreamTargetChunk } from 'mediabunny';
import type { LoadMedia } from '../../frames/media-library';
import { RenderError } from '../../render/compositor';
import type { Gl } from '../../render/gl';
import { createSceneRenderer } from '../../render/scene-renderer';
import { checkSources, failOn, visibleAssets } from '../check-sources';
import { asExportError, ExportError } from '../export-error';
import { createGifFrames, GIF_END, gifHeader } from './gif-encoder';
import type { GifFrame } from './gif-encoder';

export interface ExportGifOptions {
  document: ProjectDocument;
  settings: GifSettings;
  load: LoadMedia;
  /** Recibe el archivo por trozos, en orden. Se cierra solo si todo ha ido bien; si no, se aborta. */
  writable: WritableStream<StreamTargetChunk>;
  onProgress?: (frames: number, total: number) => void;
}

/** Se escribe de medio en medio mega: es todo lo que espera en memoria, además de una imagen. */
const CHUNK_BYTES = 512 * 1024;
/** Se compone al doble y se promedia: reducir de golpe un vídeo grande deja dientes de sierra. */
const OVERSAMPLE = 2;
const RESTORE_TIMEOUT = 10_000;
const MAX_REDRAWS = 3;
/** El formato guarda la espera de cada fotograma en 16 bits. */
const MAX_DELAY = 65_535;

/**
 * Exporta un tramo del proyecto a GIF animado, sin más memoria que la de una imagen. Compone con las mismas
 * piezas que la vista previa. Pensado para un Worker propio: cancelar es terminarlo.
 */
export async function exportGif({ writable, ...options }: ExportGifOptions): Promise<void> {
  const file = createFile(writable.getWriter());
  try {
    await writeGif(options, file.add);
    await file.close();
  } catch (error) {
    await file.abort(error);
    throw asExportError(error);
  }
}

function createFile(writer: WritableStreamDefaultWriter<StreamTargetChunk>) {
  let waiting: Uint8Array[] = [];
  let size = 0;
  let position = 0;
  const flush = async () => {
    const data = new Uint8Array(size);
    let at = 0;
    for (const part of waiting) {
      data.set(part, at);
      at += part.length;
    }
    waiting = [];
    size = 0;
    await writer.write({ type: 'write', data, position });
    position += data.length;
  };
  return {
    async add(part: Uint8Array) {
      waiting.push(part);
      size += part.length;
      if (size >= CHUNK_BYTES) await flush();
    },
    async close() {
      if (size > 0) await flush();
      await writer.close();
    },
    abort: (reason: unknown) => writer.abort(reason).catch(() => undefined),
  };
}

async function writeGif(
  { document, load, onProgress, ...options }: Omit<ExportGifOptions, 'writable'>,
  add: (part: Uint8Array) => Promise<void>,
): Promise<void> {
  const settings = gifSettingsSchema.parse(options.settings);
  const { width, height, fps } = settings;
  const total = gifFrameCount(document, settings);
  if (total === 0) throw new ExportError('empty');
  await checkSources(visibleAssets(document), load);

  const picture = createPicture(document, width, height, load);
  try {
    await add(gifHeader(width, height));
    const encode = createGifFrames(width, height);
    /** Centésimas de segundo, que es la precisión del formato. Redondear la suma evita que se atrase. */
    const clock = (frame: number) => Math.round((frame * 100) / fps);
    // Un fotograma se escribe cuando se sabe cuánto dura: hasta el siguiente que cambia algo.
    let shown: { frame: GifFrame; since: number } | undefined;
    const release = async (until: number) => {
      if (shown) await add(shown.frame(Math.min(MAX_DELAY, clock(until) - clock(shown.since))));
    };
    for (let index = 0; index < total; index++) {
      const pixels = await picture.at(gifFrameTime(settings, index));
      const frame = pixels && encode(pixels);
      if (frame) {
        await release(index);
        shown = { frame, since: index };
      }
      onProgress?.(index + 1, total);
    }
    await release(total);
    await add(GIF_END);
  } finally {
    picture.dispose();
  }
}

/** Compone cada instante y lo entrega en RGBA, de arriba abajo, o `undefined` si es idéntico al anterior. */
function createPicture(document: ProjectDocument, width: number, height: number, load: LoadMedia) {
  const [wide, tall] = [width * OVERSAMPLE, height * OVERSAMPLE];
  const canvas = new OffscreenCanvas(wide, tall);
  let onRestored: () => void = () => undefined;
  const renderer = createSceneRenderer({ canvas, load, onRestored: () => onRestored() });
  // El mismo contexto que ya usa el compositor.
  const gl = canvas.getContext('webgl2') as Gl | null;
  if (gl?.drawingBufferWidth !== wide || gl.drawingBufferHeight !== tall) {
    renderer.dispose();
    throw new ExportError('graphics-unavailable');
  }
  const restored = () =>
    new Promise<void>((resolve, reject) => {
      onRestored = resolve;
      setTimeout(() => reject(new ExportError('graphics-lost')), RESTORE_TIMEOUT);
    });
  const large = new Uint8Array(wide * tall * 4);
  const small = new Uint8Array(width * height * 4);

  const read = () => {
    gl.bindFramebuffer(gl.READ_FRAMEBUFFER, null);
    gl.bindBuffer(gl.PIXEL_PACK_BUFFER, null);
    // Justo después de dibujar: el lienzo no conserva su contenido.
    gl.readPixels(0, 0, wide, tall, gl.RGBA, gl.UNSIGNED_BYTE, large);
    if (gl.isContextLost()) throw new RenderError('context-lost');
    // WebGL empieza a contar por abajo.
    for (let y = 0, to = 0; y < height; y++) {
      let from = (tall - 1 - y * 2) * wide * 4;
      for (let x = 0; x < width; x++, to += 4, from += 8) {
        for (let channel = 0; channel < 3; channel++) {
          const at = from + channel;
          const upper = (large[at] ?? 0) + (large[at + 4] ?? 0);
          const lower = (large[at - wide * 4] ?? 0) + (large[at - wide * 4 + 4] ?? 0);
          small[to + channel] = (upper + lower + 2) >> 2;
        }
      }
    }
    return small;
  };

  return {
    dispose: renderer.dispose,
    async at(time: number): Promise<Uint8Array | undefined> {
      for (let attempt = 1; ; attempt++) {
        try {
          const { drawn, problems } = await renderer.renderChange(document, time);
          failOn(problems);
          return drawn ? read() : undefined;
        } catch (error) {
          const lost = error instanceof RenderError && error.code === 'context-lost';
          if (!lost || attempt === MAX_REDRAWS) throw error;
          await restored();
        }
      }
    },
  };
}
