import { RenderError } from '../render/compositor';
import { createProgram, createTexture } from '../render/gl';
import type { Gl } from '../render/gl';

const VERTEX = /* glsl */ `#version 300 es
void main() {
  // Un triángulo que cubre toda la superficie.
  gl_Position = vec4(gl_VertexID == 1 ? 3.0 : -1.0, gl_VertexID == 2 ? 3.0 : -1.0, 0.0, 1.0);
}`;

/**
 * Cada píxel RGBA de salida son cuatro bytes seguidos de NV12: primero todas las filas de luma y
 * después las de croma, con U y V alternados.
 */
const FRAGMENT = /* glsl */ `#version 300 es
precision highp float;
precision highp int;
uniform sampler2D u_texture;
out vec4 o_color;
const vec3 LUMA = vec3(0.2126, 0.7152, 0.0722);

vec3 pixel(int x, int y) {
  ivec2 size = textureSize(u_texture, 0);
  // La primera fila del lienzo es la de abajo.
  return texelFetch(u_texture, ivec2(clamp(x, 0, size.x - 1), size.y - 1 - y), 0).rgb;
}
float luma(int x, int y) {
  return (16.0 + 219.0 * dot(pixel(x, y), LUMA)) / 255.0;
}
vec3 row(int x, int y) {
  return 0.25 * pixel(x - 1, y) + 0.5 * pixel(x, y) + 0.25 * pixel(x + 1, y);
}
// El croma de H.264 coincide con la columna izquierda de cada pareja y queda entre las dos filas.
vec2 chroma(int x, int y) {
  vec3 color = 0.5 * (row(2 * x, 2 * y) + row(2 * x, 2 * y + 1));
  float light = dot(color, LUMA);
  return (128.0 + 224.0 * vec2((color.b - light) / 1.8556, (color.r - light) / 1.5748)) / 255.0;
}
void main() {
  ivec2 p = ivec2(gl_FragCoord.xy);
  int height = textureSize(u_texture, 0).y;
  if (p.y < height) {
    int x = 4 * p.x;
    o_color = vec4(luma(x, p.y), luma(x + 1, p.y), luma(x + 2, p.y), luma(x + 3, p.y));
  } else {
    o_color = vec4(chroma(2 * p.x, p.y - height), chroma(2 * p.x + 1, p.y - height));
  }
}`;

export interface Nv12Reader {
  /** Lo que hay en el lienzo. El resultado se reutiliza en la siguiente lectura. */
  read: () => Nv12Picture;
  /**
   * Empieza a leer lo que hay en el lienzo sin parar a la tarjeta gráfica, que puede ir componiendo lo
   * siguiente. La función devuelta espera el resultado; hay que llamarlas en orden y una sola vez.
   */
  start: () => () => Promise<Nv12Picture>;
}

export interface Nv12Picture {
  data: Uint8Array<ArrayBuffer>;
  layout: PlaneLayout[];
}

/**
 * Convierte el lienzo a YUV 4:2:0 BT.709 de rango limitado. Si se entrega el lienzo al codificador,
 * cada navegador elige matriz y rango a su manera: Chromium escribe rango completo, que muchos
 * reproductores muestran con los negros y los blancos cambiados.
 */
export function createNv12Reader(gl: Gl, width: number, height: number): Nv12Reader {
  const program = createProgram(gl, VERTEX, FRAGMENT);
  // Cuatro bytes por píxel: el ancho de cada fila es múltiplo de cuatro.
  const stride = Math.ceil(width / 4) * 4;
  const rows = height * 1.5;
  const surface = (columns: number, lines: number) => {
    const texture = createTexture(gl);
    gl.texStorage2D(gl.TEXTURE_2D, 1, gl.RGBA8, columns, lines);
    const framebuffer = gl.createFramebuffer();
    gl.bindFramebuffer(gl.FRAMEBUFFER, framebuffer);
    gl.framebufferTexture2D(gl.FRAMEBUFFER, gl.COLOR_ATTACHMENT0, gl.TEXTURE_2D, texture, 0);
    return { texture, framebuffer };
  };
  const copy = surface(width, height);
  const packed = surface(stride / 4, rows);
  const data = new Uint8Array(stride * rows);
  const layout = [
    { offset: 0, stride },
    { offset: stride * height, stride },
  ];

  /** Convierte lo que hay en el lienzo y lo deja listo para leerse. */
  const convert = () => {
    gl.bindFramebuffer(gl.READ_FRAMEBUFFER, null);
    gl.bindFramebuffer(gl.DRAW_FRAMEBUFFER, copy.framebuffer);
    const area = [0, 0, width, height] as const;
    gl.blitFramebuffer(...area, ...area, gl.COLOR_BUFFER_BIT, gl.NEAREST);

    gl.bindFramebuffer(gl.FRAMEBUFFER, packed.framebuffer);
    gl.viewport(0, 0, stride / 4, rows);
    gl.blendFunc(gl.ONE, gl.ZERO);
    gl.bindTexture(gl.TEXTURE_2D, copy.texture);
    program.use({});
    gl.drawArrays(gl.TRIANGLES, 0, 3);
  };
  const failIfLost = () => {
    if (gl.isContextLost()) throw new RenderError('context-lost');
  };
  const buffers: WebGLBuffer[] = [];

  return {
    read() {
      convert();
      gl.readPixels(0, 0, stride / 4, rows, gl.RGBA, gl.UNSIGNED_BYTE, data);
      failIfLost();
      return { data, layout };
    },

    start() {
      convert();
      const buffer = buffers.pop() ?? createBuffer(gl, data.length);
      gl.bindBuffer(gl.PIXEL_PACK_BUFFER, buffer);
      gl.readPixels(0, 0, stride / 4, rows, gl.RGBA, gl.UNSIGNED_BYTE, 0);
      gl.bindBuffer(gl.PIXEL_PACK_BUFFER, null);
      const fence = gl.fenceSync(gl.SYNC_GPU_COMMANDS_COMPLETE, 0);
      gl.flush();
      failIfLost();
      return async () => {
        if (fence) await signaled(gl, fence);
        gl.bindBuffer(gl.PIXEL_PACK_BUFFER, buffer);
        gl.getBufferSubData(gl.PIXEL_PACK_BUFFER, 0, data);
        gl.bindBuffer(gl.PIXEL_PACK_BUFFER, null);
        gl.deleteSync(fence);
        failIfLost();
        buffers.push(buffer);
        return { data, layout };
      };
    },
  };
}

function createBuffer(gl: Gl, size: number): WebGLBuffer {
  const buffer = gl.createBuffer();
  gl.bindBuffer(gl.PIXEL_PACK_BUFFER, buffer);
  gl.bufferData(gl.PIXEL_PACK_BUFFER, size, gl.STREAM_READ);
  return buffer;
}

/** El navegador solo actualiza el estado entre tareas, así que hay que cederle el turno. */
async function signaled(gl: Gl, fence: WebGLSync): Promise<void> {
  while (gl.getSyncParameter(fence, gl.SYNC_STATUS) === gl.UNSIGNALED) {
    if (gl.isContextLost()) return;
    await new Promise((resolve) => setTimeout(resolve, 0));
  }
}
