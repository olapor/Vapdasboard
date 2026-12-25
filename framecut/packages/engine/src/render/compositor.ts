import type {
  ClipLayer,
  ColorAdjustments,
  FrameGraph,
  LayerEffect,
  TextStyle,
  TransitionLayer,
  TransitionType,
} from '@framecut/core';
import { LruCache } from '../lru-cache';
import {
  contain,
  effectSize,
  FULL_FRAME,
  layerMatrix,
  orientationMatrix,
  type QuarterTurn,
  type Size,
} from './geometry';
import { buildMipmaps, createProgram, createSurfacePool, createTexture } from './gl';
import type { Gl, Program, Surface } from './gl';
import {
  BLUR_FRAGMENT,
  GRAIN_FRAGMENT,
  LAYER_FRAGMENT,
  MONOCHROME_FRAGMENT,
  QUAD_VERTEX,
  TRANSITION_FRAGMENT,
  VIGNETTE_FRAGMENT,
} from './shaders';
import { rasterizeText } from './text-image';

export type RenderErrorCode =
  /** Este navegador no ofrece WebGL2 aquí. */
  | 'webgl-unavailable'
  /** El sistema ha retirado la tarjeta gráfica. Suele devolverla: se avisa con `onRestored`. */
  | 'context-lost';

export class RenderError extends Error {
  constructor(readonly code: RenderErrorCode) {
    super(code);
    this.name = 'RenderError';
  }
}

/** Imagen de una capa de vídeo o de imagen, lista para subirse a la tarjeta gráfica. */
export interface LayerImage {
  /** Textura que ocupa. Una imagen nueva con la misma clave sustituye a la anterior. */
  slot: string;
  /** Identifica el contenido: si no cambia, no se vuelve a subir. */
  version: string;
  /** Dimensiones tal como se ve, con el giro aplicado. */
  width: number;
  height: number;
  rotation: QuarterTurn;
  flip: boolean;
  /** El origen trae transparencia sin premultiplicar. */
  straightAlpha: boolean;
  /** Presta el origen solo durante la llamada. */
  withSource: (use: (source: TexImageSource | RawPixels) => void) => void;
}

/** Píxeles RGBA ya convertidos. */
export interface RawPixels {
  width: number;
  height: number;
  data: Uint8Array;
}

/** Imagen de una capa que no es texto, o `undefined` para dejarla fuera. */
export type ImageResolver = (layer: ClipLayer) => LayerImage | undefined;

export interface Compositor {
  /** No hay tarjeta gráfica: el navegador la imita con el procesador. */
  readonly software: boolean;
  /** Tamaño de salida. No tiene por qué ser el del proyecto. */
  resize: (width: number, height: number) => void;
  /**
   * Dibuja la imagen en el lienzo. `time` es el instante de la timeline, en flicks: solo decide el
   * grano. Mismo grafo, tiempo y tamaño, misma imagen. Lanza `RenderError` si se pierde el contexto.
   */
  render: (graph: FrameGraph, resolve: ImageResolver, time: number) => void;
  dispose: () => void;
}

export interface CompositorOptions {
  onLost?: () => void;
  /** El contexto ha vuelto, vacío: hay que volver a dibujar. */
  onRestored?: () => void;
}

const TRANSITIONS: Record<TransitionType, number> = {
  dissolve: 0,
  'dip-to-black': 1,
  'wipe-left': 2,
  'slide-left': 3,
};

/** Desenfoque máximo, como fracción del lado menor de la capa. */
const MAX_BLUR = 0.05;
/** Por encima de este radio se desenfoca una copia reducida: el resultado es el mismo y cuesta mucho menos. */
const MAX_SIGMA = 6;
/** Filas del grano. Fijas, para que tenga el mismo tamaño aparente en cualquier salida. */
const GRAIN_ROWS = 540;
/** El grano cambia en cada fotograma a cualquier frecuencia admitida. Son flicks: 1/240 s. */
const GRAIN_STEP = 2_940_000;
/** Píxeles de textura que se conservan entre fotogramas: unos 256 MB. */
const TEXTURE_PIXELS = 64_000_000;
const MAX_TEXT_SCALE = 4;

interface Texture extends Size {
  handle: WebGLTexture;
  version: string;
  rotation: QuarterTurn;
  flip: boolean;
  mipmaps: boolean;
}

interface Target extends Size {
  framebuffer: WebGLFramebuffer | null;
}

/** Compone un `FrameGraph` con WebGL2. Es la misma pieza en la vista previa y al exportar. */
export function createCompositor(
  canvas: OffscreenCanvas | HTMLCanvasElement,
  { onLost, onRestored }: CompositorOptions = {},
): Compositor {
  const gl = canvas.getContext('webgl2', {
    alpha: false,
    antialias: false,
    depth: false,
    premultipliedAlpha: true,
  }) as Gl | null;
  if (!gl) throw new RenderError('webgl-unavailable');

  let resources = createResources(gl);

  const handleLost = (event: Event) => {
    event.preventDefault(); // Sin esto, el navegador no lo devuelve nunca.
    onLost?.();
  };
  const handleRestored = () => {
    resources = createResources(gl);
    onRestored?.();
  };
  // La unión de los dos tipos de lienzo no comparte firma, pero sí los eventos.
  const events: EventTarget = canvas;
  events.addEventListener('webglcontextlost', handleLost);
  events.addEventListener('webglcontextrestored', handleRestored);

  return {
    software: isSoftware(gl),
    resize(width, height) {
      // Asignar el mismo valor borraría el lienzo.
      if (canvas.width !== width) canvas.width = width;
      if (canvas.height !== height) canvas.height = height;
    },
    render(graph, resolve, time) {
      if (gl.isContextLost()) throw new RenderError('context-lost');
      renderGraph(gl, resources, graph, resolve, time, {
        framebuffer: null,
        width: canvas.width,
        height: canvas.height,
      });
      if (gl.isContextLost()) throw new RenderError('context-lost');
    },
    dispose() {
      events.removeEventListener('webglcontextlost', handleLost);
      events.removeEventListener('webglcontextrestored', handleRestored);
      gl.getExtension('WEBGL_lose_context')?.loseContext();
    },
  };
}

function isSoftware(gl: Gl): boolean {
  const info = gl.getExtension('WEBGL_debug_renderer_info');
  const name = String(gl.getParameter(info ? info.UNMASKED_RENDERER_WEBGL : gl.RENDERER));
  return /swiftshader|llvmpipe|softpipe|software|basic render/i.test(name);
}

function createResources(gl: Gl) {
  const program = (fragment: string) => createProgram(gl, QUAD_VERTEX, fragment);
  gl.bindVertexArray(gl.createVertexArray());
  gl.enable(gl.BLEND);
  gl.pixelStorei(gl.UNPACK_ALIGNMENT, 1);
  return {
    layer: program(LAYER_FRAGMENT),
    blur: program(BLUR_FRAGMENT),
    vignette: program(VIGNETTE_FRAGMENT),
    grain: program(GRAIN_FRAGMENT),
    monochrome: program(MONOCHROME_FRAGMENT),
    transition: program(TRANSITION_FRAGMENT),
    surfaces: createSurfacePool(gl),
    textures: new LruCache<Texture>(TEXTURE_PIXELS, (texture) => gl.deleteTexture(texture.handle)),
    maxSide: Math.min(8192, Number(gl.getParameter(gl.MAX_TEXTURE_SIZE))),
  };
}

type Resources = ReturnType<typeof createResources>;

interface Frame {
  gl: Gl;
  resources: Resources;
  resolve: ImageResolver;
  time: number;
  output: Size;
}

function renderGraph(
  gl: Gl,
  resources: Resources,
  graph: FrameGraph,
  resolve: ImageResolver,
  time: number,
  target: Target,
): void {
  const frame: Frame = { gl, resources, resolve, time, output: target };
  gl.bindFramebuffer(gl.FRAMEBUFFER, null);
  gl.clearColor(...parseColor(graph.background), 1);
  gl.clear(gl.COLOR_BUFFER_BIT);
  for (const layer of graph.layers) {
    if (layer.kind === 'clip') drawClip(frame, layer, target);
    else drawTransition(frame, layer, target);
  }
  resources.surfaces.recycle();
}

function parseColor(hex: string): [number, number, number] {
  const value = Number.parseInt(hex.slice(1), 16);
  return [(value >> 16) / 255, ((value >> 8) & 255) / 255, (value & 255) / 255];
}

function drawQuad(
  { gl }: Frame,
  target: Target,
  program: Program,
  uniforms: Parameters<Program['use']>[0],
  blend = false,
): void {
  gl.bindFramebuffer(gl.FRAMEBUFFER, target.framebuffer);
  gl.viewport(0, 0, target.width, target.height);
  gl.blendFunc(gl.ONE, blend ? gl.ONE_MINUS_SRC_ALPHA : gl.ZERO);
  program.use({
    u_matrix: FULL_FRAME,
    u_size: [target.width, target.height],
    // En las superficies intermedias, la primera fila es la de arriba, como en las imágenes.
    u_flip: target.framebuffer ? -1 : 1,
    ...uniforms,
  });
  gl.drawArrays(gl.TRIANGLE_STRIP, 0, 4);
}

function drawTransition(frame: Frame, layer: TransitionLayer, target: Target): void {
  const { gl, resources, output } = frame;
  const progress = clamp01(layer.progress);
  // En los extremos la imagen es exactamente la de uno de los dos clips.
  if (progress === 0) return drawClip(frame, layer.from, target);
  if (progress === 1) return drawClip(frame, layer.to, target);
  const [from, to] = [layer.from, layer.to].map((clip) => {
    const surface = resources.surfaces.acquire(output);
    drawClip(frame, clip, surface);
    return surface;
  }) as [Surface, Surface];
  gl.activeTexture(gl.TEXTURE1);
  gl.bindTexture(gl.TEXTURE_2D, to.texture);
  gl.activeTexture(gl.TEXTURE0);
  gl.bindTexture(gl.TEXTURE_2D, from.texture);
  drawQuad(
    frame,
    target,
    resources.transition,
    { u_to: 1, u_type: TRANSITIONS[layer.type], u_progress: progress },
    true,
  );
}

function drawClip(frame: Frame, layer: ClipLayer, target: Target): void {
  const { gl, resources, output } = frame;
  const opacity = clamp01(layer.transform.opacity);
  if (opacity === 0 || layer.transform.scale <= 0) return;
  const texture = layerTexture(frame, layer);
  if (!texture) return;

  const size = contain(texture, output);
  const effects = layer.effects.filter((effect) => effect.amount > 0);
  const source = {
    u_orientation: orientationMatrix(texture.rotation, texture.flip),
    u_shrink: !texture.mipmaps && reduction(texture, layer, output) > 1.3,
  };
  const placement = {
    u_matrix: layerMatrix(size, layer.transform, output),
    u_size: [size.width * layer.transform.scale, size.height * layer.transform.scale],
    u_opacity: opacity,
  };
  if (effects.length === 0) {
    const uniforms = { ...source, ...placement, ...colorUniforms(layer.color) };
    drawQuad(frame, target, resources.layer, uniforms, true);
    return;
  }

  // Los efectos se aplican sobre la imagen de la capa, antes de colocarla: la siguen al moverla.
  const limit = Math.min(resources.maxSide, 2 * Math.max(output.width, output.height));
  const area = effectSize(size, layer.transform.scale, limit);
  let surface = resources.surfaces.acquire(area);
  gl.bindTexture(gl.TEXTURE_2D, texture.handle);
  drawQuad(frame, surface, resources.layer, {
    ...source,
    ...colorUniforms(layer.color),
    u_opacity: 1,
  });
  for (const effect of effects) surface = applyEffect(frame, effect, surface);
  gl.bindTexture(gl.TEXTURE_2D, surface.texture);
  const uniforms = {
    ...placement,
    u_orientation: orientationMatrix(0, false),
    u_shrink: false,
    u_adjust: false,
  };
  drawQuad(frame, target, resources.layer, uniforms, true);
}

function colorUniforms(color: ColorAdjustments) {
  return {
    u_adjust: Object.values(color).some((value) => value !== 0),
    u_exposure: color.exposure,
    u_contrast: color.contrast,
    u_saturation: color.saturation,
    u_balance: [color.temperature, color.tint],
  };
}

function applyEffect(frame: Frame, effect: LayerEffect, input: Surface): Surface {
  const { gl, resources, time } = frame;
  if (effect.type === 'blur') return blur(frame, input, effect.amount);
  const result = resources.surfaces.acquire(input);
  gl.bindTexture(gl.TEXTURE_2D, input.texture);
  drawQuad(frame, result, resources[effect.type], {
    u_amount: clamp01(effect.amount),
    u_cells: [(GRAIN_ROWS * input.width) / input.height, GRAIN_ROWS],
    u_seed: Math.floor(time / GRAIN_STEP) % 2 ** 32,
  });
  return result;
}

function blur(frame: Frame, input: Surface, amount: number): Surface {
  const { gl, resources } = frame;
  const sigma = clamp01(amount) * MAX_BLUR * Math.min(input.width, input.height);
  const factor = Math.max(1, sigma / MAX_SIGMA);
  const area = {
    width: Math.max(1, Math.round(input.width / factor)),
    height: Math.max(1, Math.round(input.height / factor)),
  };
  let source = input;
  if (factor > 1) {
    source = resources.surfaces.acquire(area);
    gl.bindTexture(gl.TEXTURE_2D, input.texture);
    buildMipmaps(gl);
    const uniforms = {
      u_orientation: orientationMatrix(0, false),
      u_opacity: 1,
      u_shrink: false,
      u_adjust: false,
    };
    drawQuad(frame, source, resources.layer, uniforms);
  }
  for (const direction of [
    [1 / area.width, 0],
    [0, 1 / area.height],
  ]) {
    const result = resources.surfaces.acquire(area);
    gl.bindTexture(gl.TEXTURE_2D, source.texture);
    drawQuad(frame, result, resources.blur, { u_step: direction, u_sigma: sigma / factor });
    source = result;
  }
  return source;
}

/** Deja activa la textura de la capa, subiéndola si su contenido ha cambiado. */
function layerTexture(frame: Frame, layer: ClipLayer): Texture | undefined {
  const { gl, resources, output } = frame;
  const image =
    layer.source.kind === 'text'
      ? textImage(layer.source.text, layer.transform.scale, output, resources.maxSide)
      : frame.resolve(layer);
  if (!image) return undefined;

  const { slot, version, width, height, rotation, flip } = image;
  let texture = resources.textures.get(slot);
  if (texture) gl.bindTexture(gl.TEXTURE_2D, texture.handle);
  if (texture?.version !== version) {
    const handle = texture?.handle ?? createTexture(gl);
    gl.pixelStorei(gl.UNPACK_PREMULTIPLY_ALPHA_WEBGL, image.straightAlpha);
    image.withSource((source) => {
      if ('data' in source && source.data instanceof Uint8Array) {
        const { data, width: w, height: h } = source;
        gl.texImage2D(gl.TEXTURE_2D, 0, gl.RGBA, w, h, 0, gl.RGBA, gl.UNSIGNED_BYTE, data);
      } else {
        gl.texImage2D(
          gl.TEXTURE_2D,
          0,
          gl.RGBA,
          gl.RGBA,
          gl.UNSIGNED_BYTE,
          source as TexImageSource,
        );
      }
    });
    gl.texParameteri(gl.TEXTURE_2D, gl.TEXTURE_MIN_FILTER, gl.LINEAR);
    texture = { handle, version, width, height, rotation, flip, mipmaps: false };
    // Se renueva la entrada sin liberar la textura, que se sigue usando.
    resources.textures.replace(slot, texture, width * height);
  }
  // Por debajo de la cuarta parte, cuatro lecturas por píxel ya no bastan.
  if (!texture.mipmaps && reduction(texture, layer, output) > 4) {
    buildMipmaps(gl);
    texture.mipmaps = true;
  }
  return texture;
}

/** Cuántos píxeles de la imagen caben, a lo ancho, en uno de la salida. */
const reduction = (texture: Texture, layer: ClipLayer, output: Size) =>
  texture.width / (contain(texture, output).width * layer.transform.scale);

function textImage(
  style: TextStyle,
  scale: number,
  output: Size,
  maxSide: number,
): LayerImage | undefined {
  if (style.content.trim() === '') return undefined;
  // Por potencias de dos: ampliar un texto con keyframes no obliga a dibujarlo en cada fotograma.
  const wanted = Math.min(MAX_TEXT_SCALE, 2 ** Math.ceil(Math.log2(Math.max(1, scale))));
  const sharpness = Math.min(wanted, maxSide / Math.max(output.width, output.height));
  const width = Math.round(output.width * sharpness);
  const height = Math.round(output.height * sharpness);
  const version = JSON.stringify([style, width, height]);
  return {
    slot: `text:${version}`,
    version,
    width,
    height,
    rotation: 0,
    flip: false,
    straightAlpha: true,
    withSource: (use) => use(rasterizeText(style, { width, height })),
  };
}

const clamp01 = (value: number) => Math.min(1, Math.max(0, value));
