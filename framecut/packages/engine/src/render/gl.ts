import type { Size } from './geometry';

export type Gl = WebGL2RenderingContext;

type UniformValue = number | boolean | readonly number[];

export interface Program {
  /** Activa el programa y fija sus parámetros. Los que no use el sombreador se ignoran. */
  use: (uniforms: Record<string, UniformValue>) => void;
}

export function createProgram(gl: Gl, vertex: string, fragment: string): Program {
  const program = gl.createProgram();
  for (const [type, source] of [
    [gl.VERTEX_SHADER, vertex],
    [gl.FRAGMENT_SHADER, fragment],
  ] as const) {
    const shader = gl.createShader(type);
    if (!shader) throw new Error('No se pudo crear el sombreador');
    gl.shaderSource(shader, source);
    gl.compileShader(shader);
    gl.attachShader(program, shader);
    gl.deleteShader(shader);
  }
  gl.linkProgram(program);
  if (!gl.getProgramParameter(program, gl.LINK_STATUS) && !gl.isContextLost()) {
    const logs = gl.getAttachedShaders(program)?.map((shader) => gl.getShaderInfoLog(shader));
    throw new Error(`Sombreador no válido: ${gl.getProgramInfoLog(program)} ${logs?.join(' ')}`);
  }

  const setters = new Map<string, (value: UniformValue) => void>();
  const count = Number(gl.getProgramParameter(program, gl.ACTIVE_UNIFORMS) ?? 0);
  for (let index = 0; index < count; index++) {
    const info = gl.getActiveUniform(program, index);
    const location = info && gl.getUniformLocation(program, info.name);
    if (info && location) setters.set(info.name, uniformSetter(gl, info.type, location));
  }
  return {
    use(uniforms) {
      gl.useProgram(program);
      for (const [name, value] of Object.entries(uniforms)) setters.get(name)?.(value);
    },
  };
}

function uniformSetter(
  gl: Gl,
  type: number,
  location: WebGLUniformLocation,
): (value: UniformValue) => void {
  switch (type) {
    case gl.FLOAT:
      return (value) => gl.uniform1f(location, Number(value));
    case gl.UNSIGNED_INT:
      return (value) => gl.uniform1ui(location, Number(value));
    case gl.FLOAT_VEC2:
      return (value) => gl.uniform2fv(location, value as number[]);
    case gl.FLOAT_VEC3:
      return (value) => gl.uniform3fv(location, value as number[]);
    case gl.FLOAT_MAT3:
      return (value) => gl.uniformMatrix3fv(location, false, value as number[]);
    default:
      return (value) => gl.uniform1i(location, Number(value)); // int, bool y sampler2D
  }
}

export function createTexture(gl: Gl): WebGLTexture {
  const texture = gl.createTexture();
  gl.bindTexture(gl.TEXTURE_2D, texture);
  gl.texParameteri(gl.TEXTURE_2D, gl.TEXTURE_WRAP_S, gl.CLAMP_TO_EDGE);
  gl.texParameteri(gl.TEXTURE_2D, gl.TEXTURE_WRAP_T, gl.CLAMP_TO_EDGE);
  gl.texParameteri(gl.TEXTURE_2D, gl.TEXTURE_MAG_FILTER, gl.LINEAR);
  gl.texParameteri(gl.TEXTURE_2D, gl.TEXTURE_MIN_FILTER, gl.LINEAR);
  return texture;
}

/** Prepara versiones reducidas de la textura activa, para que encogerla no produzca dientes de sierra. */
export function buildMipmaps(gl: Gl): void {
  gl.generateMipmap(gl.TEXTURE_2D);
  gl.texParameteri(gl.TEXTURE_2D, gl.TEXTURE_MIN_FILTER, gl.LINEAR_MIPMAP_LINEAR);
}

/** Superficie intermedia sobre la que se puede dibujar y que después se lee como textura. */
export interface Surface extends Size {
  framebuffer: WebGLFramebuffer;
  texture: WebGLTexture;
}

/** Reutiliza las superficies de un fotograma a otro. Solo guarda las del último tamaño pedido. */
export function createSurfacePool(gl: Gl) {
  let free: Surface[] = [];
  let used: Surface[] = [];
  const destroy = (surface: Surface) => {
    gl.deleteFramebuffer(surface.framebuffer);
    gl.deleteTexture(surface.texture);
  };
  return {
    /** Entrega una superficie transparente, válida hasta `recycle`. */
    acquire({ width, height }: Size): Surface {
      const index = free.findIndex((item) => item.width === width && item.height === height);
      const surface = free.splice(index, index === -1 ? 0 : 1)[0] ?? create(gl, width, height);
      used.push(surface);
      gl.bindFramebuffer(gl.FRAMEBUFFER, surface.framebuffer);
      gl.clearColor(0, 0, 0, 0);
      gl.clear(gl.COLOR_BUFFER_BIT);
      gl.bindTexture(gl.TEXTURE_2D, surface.texture);
      gl.texParameteri(gl.TEXTURE_2D, gl.TEXTURE_MIN_FILTER, gl.LINEAR);
      return surface;
    },
    /** Fin del fotograma: lo que este no ha usado se libera. */
    recycle(): void {
      free.forEach(destroy);
      free = used;
      used = [];
    },
  };
}

function create(gl: Gl, width: number, height: number): Surface {
  const texture = createTexture(gl);
  gl.texImage2D(gl.TEXTURE_2D, 0, gl.RGBA8, width, height, 0, gl.RGBA, gl.UNSIGNED_BYTE, null);
  const framebuffer = gl.createFramebuffer();
  gl.bindFramebuffer(gl.FRAMEBUFFER, framebuffer);
  gl.framebufferTexture2D(gl.FRAMEBUFFER, gl.COLOR_ATTACHMENT0, gl.TEXTURE_2D, texture, 0);
  return { width, height, texture, framebuffer };
}
