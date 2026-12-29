import { curveTable, framedSize, IDENTITY_TRANSFORM, lutBytes } from '@framecut/core';
import type {
  BlendMode,
  ClipLayer,
  FrameGraph,
  FrameLayer,
  Framing,
  LayerEffect,
  TransitionLayer,
  Lut,
  ToneCurves,
  TransitionType,
} from '@framecut/core';
import { LruCache } from '../lru-cache';
import {
  effectSize,
  FULL_FRAME,
  layerMatrix,
  orientationMatrix,
  sourceMatrix,
  type QuarterTurn,
  type Size,
} from './geometry';
import { buildMipmaps, createProgram, createSurfacePool, createTexture } from './gl';
import type { Gl, Program, Surface } from './gl';
import {
  ABERRATION_FRAGMENT,
  BLEND_FRAGMENT,
  BLUR_FRAGMENT,
  GLITCH_FRAGMENT,
  GLOW_FRAGMENT,
  GRAIN_FRAGMENT,
  LAYER_FRAGMENT,
  MONOCHROME_FRAGMENT,
  PIXELATE_FRAGMENT,
  QUAD_VERTEX,
  SHARPEN_FRAGMENT,
  TRANSITION_FRAGMENT,
  VIGNETTE_FRAGMENT,
} from './shaders';
import { rasterizeText } from './text-image';
import { shownText } from './text-box';
import { countLetters } from './text-layout';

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

const LEFT = { u_direction: [-1, 0] };
const RIGHT = { u_direction: [1, 0] };
const UP = { u_direction: [0, -1] };
const DOWN = { u_direction: [0, 1] };

const TRANSITIONS: Record<TransitionType, Record<string, number | readonly number[]>> = {
  dissolve: { u_type: 0 },
  'dip-to-black': { u_type: 1, u_through: [0, 0, 0] },
  'dip-to-white': { u_type: 1, u_through: [1, 1, 1] },
  'wipe-left': { u_type: 2, ...LEFT },
  'wipe-right': { u_type: 2, ...RIGHT },
  'wipe-up': { u_type: 2, ...UP },
  'wipe-down': { u_type: 2, ...DOWN },
  'slide-left': { u_type: 3, ...LEFT },
  'slide-right': { u_type: 3, ...RIGHT },
  'slide-up': { u_type: 3, ...UP },
  'slide-down': { u_type: 3, ...DOWN },
  'cover-left': { u_type: 4, ...LEFT },
  'cover-right': { u_type: 4, ...RIGHT },
  'cover-up': { u_type: 4, ...UP },
  'cover-down': { u_type: 4, ...DOWN },
  zoom: { u_type: 5 },
  circle: { u_type: 6 },
  clock: { u_type: 7 },
};

/** Número de cada modo en `BLEND_FRAGMENT`. */
const BLENDS: Record<BlendMode, number> = {
  normal: 0,
  multiply: 1,
  darken: 2,
  'color-burn': 3,
  screen: 4,
  lighten: 5,
  add: 6,
  'color-dodge': 7,
  overlay: 8,
  'soft-light': 9,
  'hard-light': 10,
  difference: 11,
};

/** Desenfoque máximo, como fracción del lado menor de la capa. */
const MAX_BLUR = 0.05;
/** Por encima de este radio se desenfoca una copia reducida: el resultado es el mismo y cuesta mucho menos. */
const MAX_SIGMA = 6;
/** Lado mayor de la copia que se desenfoca como fondo. Va tan borrosa que más píxeles no se notarían. */
const BACKDROP_SIDE = 480;
/** Celdas de pixelado a lo largo del lado menor, con el efecto al mínimo y al máximo. */
const PIXEL_CELLS = { most: 240, least: 8 };
/** La interferencia cambia 12 veces por segundo, a cualquier frecuencia. */
const GLITCH_STEP = 58_800_000;
/** Curvas de color que se conservan. */
const CURVE_TEXTURES = 32;
const LUT_TEXTURES = 16;
const CURVE_STEPS = 256;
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

/** Lo que cambia en una capa con el paso del tiempo aunque su descripción sea la misma. */
export function timeSeed({ effects }: ClipLayer, time: number): string {
  const steps = { grain: GRAIN_STEP, glitch: GLITCH_STEP };
  return effects
    .map(({ type, amount }) =>
      amount > 0 && (type === 'grain' || type === 'glitch') ? Math.floor(time / steps[type]) : '',
    )
    .join();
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

/** Si el navegador dibuja con la tarjeta gráfica. Sin ella funciona igual, pero mucho más despacio. */
export function hasGraphicsCard(): boolean {
  const gl = new OffscreenCanvas(1, 1).getContext('webgl2') as Gl | null;
  if (!gl) return false;
  const found = !isSoftware(gl);
  // Los navegadores limitan cuántos contextos puede haber a la vez.
  gl.getExtension('WEBGL_lose_context')?.loseContext();
  return found;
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
    sharpen: program(SHARPEN_FRAGMENT),
    glow: program(GLOW_FRAGMENT),
    pixelate: program(PIXELATE_FRAGMENT),
    aberration: program(ABERRATION_FRAGMENT),
    glitch: program(GLITCH_FRAGMENT),
    transition: program(TRANSITION_FRAGMENT),
    blend: program(BLEND_FRAGMENT),
    curves: new LruCache<WebGLTexture>(CURVE_TEXTURES, (texture) => gl.deleteTexture(texture)),
    luts: new LruCache<WebGLTexture>(LUT_TEXTURES, (texture) => gl.deleteTexture(texture)),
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
  if (graph.layers.some(blends)) {
    renderBlended(frame, graph, target);
  } else {
    clear(gl, target, graph.background);
    for (const layer of graph.layers) drawLayer(frame, layer, target);
  }
  resources.surfaces.recycle();
}

/** Modo de una capa y, si es una transición entre dos distintos, por dónde va el paso de uno a otro. */
const blendOf = (layer: FrameLayer) =>
  layer.kind === 'clip'
    ? { from: layer.blend, to: layer.blend, progress: 0 }
    : { from: layer.from.blend, to: layer.to.blend, progress: clamp01(layer.progress) };

const blends = (layer: FrameLayer) => {
  const { from, to } = blendOf(layer);
  return from !== 'normal' || to !== 'normal';
};

/**
 * Un modo de fusión necesita leer lo que ya hay debajo, y del lienzo no se puede leer mientras se
 * dibuja en él: se compone en una superficie aparte y se copia al final.
 */
function renderBlended(frame: Frame, graph: FrameGraph, target: Target): void {
  const { gl, resources, output } = frame;
  let below = resources.surfaces.acquire(output);
  clear(gl, below, graph.background);
  for (const layer of graph.layers) {
    if (!blends(layer)) {
      drawLayer(frame, layer, below);
      continue;
    }
    const above = resources.surfaces.acquire(output);
    drawLayer(frame, layer, above);
    const result = resources.surfaces.acquire(output);
    const { from, to, progress } = blendOf(layer);
    bindPair(gl, below, above);
    drawQuad(frame, result, resources.blend, {
      u_layer: 1,
      u_from: BLENDS[from],
      u_to: BLENDS[to],
      u_progress: progress,
    });
    below = result;
  }
  gl.bindTexture(gl.TEXTURE_2D, below.texture);
  drawQuad(frame, target, resources.layer, PLAIN);
}

function clear(gl: Gl, target: Target, color: string): void {
  gl.bindFramebuffer(gl.FRAMEBUFFER, target.framebuffer);
  gl.clearColor(...parseColor(color), 1);
  gl.clear(gl.COLOR_BUFFER_BIT);
}

function drawLayer(frame: Frame, layer: FrameLayer, target: Target): void {
  if (layer.kind === 'clip') drawClip(frame, layer, target);
  else drawTransition(frame, layer, target);
}

/** Deja la primera en la unidad 0, que es la activa, y la segunda en la 1. */
function bindPair(gl: Gl, first: Surface, second: Surface): void {
  gl.activeTexture(gl.TEXTURE1);
  gl.bindTexture(gl.TEXTURE_2D, second.texture);
  gl.activeTexture(gl.TEXTURE0);
  gl.bindTexture(gl.TEXTURE_2D, first.texture);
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
  bindPair(gl, from, to);
  drawQuad(
    frame,
    target,
    resources.transition,
    { u_to: 1, u_progress: progress, ...TRANSITIONS[layer.type] },
    true,
  );
}

/** Una textura tal cual, sin ajustes de capa. */
const PLAIN = {
  u_inset: [0, 0],
  u_orientation: orientationMatrix(0, false),
  u_shrink: false,
  u_adjust: false,
  u_curved: false,
  u_lutAmount: 0,
  // Aunque no se use: dos muestras de distinto tipo no pueden compartir unidad.
  u_lut: 3,
  u_key: false,
  u_radius: 0,
  u_opacity: 1,
};

function drawClip(frame: Frame, layer: ClipLayer, target: Target): void {
  const { gl, resources, output } = frame;
  const opacity = clamp01(layer.transform.opacity);
  if (opacity === 0 || layer.transform.scale <= 0) return;
  const texture = layerTexture(frame, layer);
  if (!texture) return;

  const { framing, transform } = layer;
  const size = framedSize(texture, output, framing);
  const backdrop = layer.effects.find(({ type, amount }) => type === 'backdrop' && amount > 0);
  if (backdrop) {
    drawBackdrop(frame, layer, texture, backdrop.amount, opacity, target);
    gl.bindTexture(gl.TEXTURE_2D, texture.handle);
  }
  const effects = layer.effects.filter(({ type, amount }) => type !== 'backdrop' && amount > 0);
  const source = {
    ...sourceUniforms(texture, framing),
    u_shrink: !texture.mipmaps && reduction(texture, layer, output) > 1.3,
    ...lookUniforms(frame, layer),
    ...keyUniforms(layer),
  };
  const placement = {
    u_matrix: layerMatrix(size, transform, output),
    u_size: [size.width * transform.scale, size.height * transform.scale],
    u_radius: (framing.radius * Math.min(size.width, size.height) * transform.scale) / 2,
    u_opacity: opacity,
  };
  if (effects.length === 0) {
    drawQuad(frame, target, resources.layer, { ...source, ...placement }, true);
    return;
  }

  // Los efectos se aplican sobre la imagen de la capa, antes de colocarla: la siguen al moverla.
  const limit = Math.min(resources.maxSide, 2 * Math.max(output.width, output.height));
  const area = effectSize(size, transform.scale, limit);
  let surface = resources.surfaces.acquire(area);
  gl.bindTexture(gl.TEXTURE_2D, texture.handle);
  drawQuad(frame, surface, resources.layer, { ...PLAIN, ...source });
  for (const effect of effects) surface = applyEffect(frame, effect, surface);
  gl.bindTexture(gl.TEXTURE_2D, surface.texture);
  drawQuad(frame, target, resources.layer, { ...PLAIN, ...placement }, true);
}

/** Llena el proyecto con la propia imagen, ampliada y muy desenfocada. */
function drawBackdrop(
  frame: Frame,
  layer: ClipLayer,
  texture: Texture,
  amount: number,
  opacity: number,
  target: Target,
): void {
  const { gl, resources, output } = frame;
  const factor = Math.min(1, BACKDROP_SIDE / Math.max(output.width, output.height));
  const area = {
    width: Math.max(1, Math.round(output.width * factor)),
    height: Math.max(1, Math.round(output.height * factor)),
  };
  const size = framedSize(texture, area, { ...layer.framing, fit: 'cover' });
  if (!texture.mipmaps) {
    gl.bindTexture(gl.TEXTURE_2D, texture.handle);
    buildMipmaps(gl);
    texture.mipmaps = true;
  }
  const surface = resources.surfaces.acquire(area);
  gl.bindTexture(gl.TEXTURE_2D, texture.handle);
  drawQuad(frame, surface, resources.layer, {
    ...PLAIN,
    ...lookUniforms(frame, layer),
    ...sourceUniforms(texture, layer.framing),
    u_matrix: layerMatrix(size, IDENTITY_TRANSFORM, area),
    u_size: [size.width, size.height],
  });
  const sigma = (0.01 + 0.07 * clamp01(amount)) * Math.min(area.width, area.height);
  gl.bindTexture(gl.TEXTURE_2D, blur(frame, surface, sigma).texture);
  drawQuad(frame, target, resources.layer, { ...PLAIN, u_opacity: opacity }, true);
}

/** Qué parte de la textura se lee. */
function sourceUniforms(texture: Texture, framing: Framing) {
  const { left, top, right, bottom } = framing.crop;
  return {
    u_orientation: sourceMatrix(texture.rotation, texture.flip, framing),
    u_inset: [
      left + right > 0 ? Math.min(0.5, 0.5 / (texture.width * (1 - left - right))) : 0,
      top + bottom > 0 ? Math.min(0.5, 0.5 / (texture.height * (1 - top - bottom))) : 0,
    ],
  };
}

function keyUniforms({ chroma }: ClipLayer) {
  if (!chroma) return { u_key: false };
  return {
    u_key: true,
    u_keyColor: parseColor(chroma.color),
    u_keyRange: [chroma.tolerance, chroma.softness],
    u_spill: chroma.spill,
  };
}

function lookUniforms(frame: Frame, { color, curves, lut }: ClipLayer) {
  if (lut && lut.amount > 0) bindLut(frame, lut.table);
  const curved = Object.values(curves).some((points: unknown[]) => points.length > 0);
  if (curved) bindCurves(frame, curves);
  return {
    u_adjust: Object.values(color).some((value) => value !== 0),
    u_exposure: color.exposure,
    u_contrast: color.contrast,
    u_saturation: color.saturation,
    u_balance: [color.temperature, color.tint],
    u_tones: [color.highlights, color.shadows],
    u_curved: curved,
    u_curves: 2,
    u_lutAmount: lut?.amount ?? 0,
    u_lutSize: lut?.table.size ?? 2,
    u_lut: 3,
  };
}

/** Deja la tabla de color en la unidad 3. */
function bindLut({ gl, resources }: Frame, { id, size, data }: Lut): void {
  gl.activeTexture(gl.TEXTURE3);
  const existing = resources.luts.get(id);
  if (existing) {
    gl.bindTexture(gl.TEXTURE_3D, existing);
  } else {
    const texture = gl.createTexture();
    gl.bindTexture(gl.TEXTURE_3D, texture);
    for (const side of [gl.TEXTURE_WRAP_S, gl.TEXTURE_WRAP_T, gl.TEXTURE_WRAP_R]) {
      gl.texParameteri(gl.TEXTURE_3D, side, gl.CLAMP_TO_EDGE);
    }
    gl.texParameteri(gl.TEXTURE_3D, gl.TEXTURE_MIN_FILTER, gl.LINEAR);
    gl.texParameteri(gl.TEXTURE_3D, gl.TEXTURE_MAG_FILTER, gl.LINEAR);
    gl.pixelStorei(gl.UNPACK_PREMULTIPLY_ALPHA_WEBGL, false);
    const cube = [size, size, size] as const;
    const bytes = lutBytes({ data });
    gl.texImage3D(gl.TEXTURE_3D, 0, gl.RGB8, ...cube, 0, gl.RGB, gl.UNSIGNED_BYTE, bytes);
    resources.luts.set(id, texture);
  }
  gl.activeTexture(gl.TEXTURE0);
}

/** Deja en la unidad 2 una tabla con la curva general ya aplicada antes que la de cada canal. */
function bindCurves({ gl, resources }: Frame, curves: ToneCurves): void {
  const key = JSON.stringify([curves.master, curves.red, curves.green, curves.blue]);
  gl.activeTexture(gl.TEXTURE2);
  const existing = resources.curves.get(key);
  if (existing) {
    gl.bindTexture(gl.TEXTURE_2D, existing);
  } else {
    const master = curveTable(curves.master, CURVE_STEPS);
    // Más resolución que la tabla final: la curva del canal se lee en valores intermedios.
    const channels = [curves.red, curves.green, curves.blue].map((points) =>
      curveTable(points, CURVE_STEPS * 16),
    );
    const data = new Uint8Array(CURVE_STEPS * 4).fill(255);
    master.forEach((value, index) => {
      channels.forEach((table, channel) => {
        const output = table[Math.round(value * (table.length - 1))] ?? value;
        data[index * 4 + channel] = Math.round(output * 255);
      });
    });
    const texture = createTexture(gl);
    gl.pixelStorei(gl.UNPACK_PREMULTIPLY_ALPHA_WEBGL, false);
    gl.texImage2D(gl.TEXTURE_2D, 0, gl.RGBA, CURVE_STEPS, 1, 0, gl.RGBA, gl.UNSIGNED_BYTE, data);
    resources.curves.replace(key, texture, 1);
  }
  gl.activeTexture(gl.TEXTURE0);
}

function applyEffect(frame: Frame, effect: LayerEffect, input: Surface): Surface {
  const { gl, resources, time } = frame;
  const { type } = effect;
  const amount = clamp01(effect.amount);
  if (type === 'backdrop') return input;
  const shortest = Math.min(input.width, input.height);
  const sigma = amount * MAX_BLUR * shortest;
  if (type === 'blur') return blur(frame, input, sigma);
  const uniforms: Record<string, number | number[]> = { u_amount: amount };
  if (type === 'glow') {
    const soft = blur(frame, input, 0.03 * shortest);
    const result = resources.surfaces.acquire(input);
    bindPair(gl, input, soft);
    drawQuad(frame, result, resources.glow, { ...uniforms, u_soft: 1 });
    return result;
  }
  const result = resources.surfaces.acquire(input);
  gl.bindTexture(gl.TEXTURE_2D, input.texture);
  if (type === 'grain') {
    uniforms.u_cells = [(GRAIN_ROWS * input.width) / input.height, GRAIN_ROWS];
    uniforms.u_seed = Math.floor(time / GRAIN_STEP) % 2 ** 32;
  } else if (type === 'glitch') {
    uniforms.u_seed = Math.floor(time / GLITCH_STEP) % 2 ** 32;
  } else if (type === 'sharpen') {
    const reach = Math.max(1, input.height / 1080);
    uniforms.u_step = [reach / input.width, reach / input.height];
  } else if (type === 'pixelate') {
    // El tamaño crece de forma exponencial: así cada punto del deslizador cambia lo mismo a la vista.
    const { most, least } = PIXEL_CELLS;
    const cell = Math.max(1, shortest / (most * (least / most) ** amount));
    uniforms.u_cells = [input.width / cell, input.height / cell];
    uniforms.u_level = Math.log2(cell);
    buildMipmaps(gl);
  }
  drawQuad(frame, result, resources[type], uniforms);
  return result;
}

/** `sigma` es el radio del desenfoque, en píxeles de la superficie. */
function blur(frame: Frame, input: Surface, sigma: number): Surface {
  const { gl, resources } = frame;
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
    drawQuad(frame, source, resources.layer, PLAIN);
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
      ? textImage(layer.source, layer.transform.scale, output, resources.maxSide)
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

/** Cuántos píxeles de la imagen caben, en la dirección en que más se reduce, en uno de la salida. */
function reduction(texture: Texture, { framing, transform }: ClipLayer, output: Size): number {
  const { crop } = framing;
  const size = framedSize(texture, output, framing);
  const across = (texture.width * (1 - crop.left - crop.right)) / size.width;
  const down = (texture.height * (1 - crop.top - crop.bottom)) / size.height;
  return Math.max(across, down) / transform.scale;
}

function textImage(
  { text: style, reveal, highlight }: Extract<ClipLayer['source'], { kind: 'text' }>,
  scale: number,
  output: Size,
  maxSide: number,
): LayerImage | undefined {
  if (style.content.trim() === '') return undefined;
  // En letras enteras: entre una y la siguiente, la imagen es la misma.
  const letters = countLetters(shownText(style));
  const visible = Math.floor(clamp01(reveal) * letters + 1e-6);
  if (visible === 0 && style.box === null) return undefined;
  // Por potencias de dos: ampliar un texto con keyframes no obliga a dibujarlo en cada fotograma.
  const wanted = Math.min(MAX_TEXT_SCALE, 2 ** Math.ceil(Math.log2(Math.max(1, scale))));
  const sharpness = Math.min(wanted, maxSide / Math.max(output.width, output.height));
  const width = Math.round(output.width * sharpness);
  const height = Math.round(output.height * sharpness);
  const version = JSON.stringify([style, visible, width, height, highlight]);
  return {
    slot: `text:${version}`,
    version,
    width,
    height,
    rotation: 0,
    flip: false,
    straightAlpha: true,
    withSource: (use) => use(rasterizeText(style, { width, height }, visible / letters, highlight)),
  };
}

const clamp01 = (value: number) => Math.min(1, Math.max(0, value));
