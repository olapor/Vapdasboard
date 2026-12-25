/**
 * Todas las texturas llevan el origen arriba a la izquierda y alfa premultiplicado. Los valores se
 * mezclan tal como se guardan (sRGB), igual que en CSS y en los editores de vídeo habituales.
 */
export const QUAD_VERTEX = /* glsl */ `#version 300 es
uniform mat3 u_matrix;
uniform vec2 u_size;
uniform float u_flip;
out vec2 v_uv;
void main() {
  // Un píxel de más por cada lado, para suavizar los bordes que no caen en la rejilla.
  vec2 margin = 1.0 / u_size;
  v_uv = mix(-margin, 1.0 + margin, vec2(gl_VertexID & 1, gl_VertexID >> 1));
  vec2 position = (u_matrix * vec3(v_uv, 1.0)).xy;
  gl_Position = vec4(position.x, position.y * u_flip, 0.0, 1.0);
}`;

const HEADER = /* glsl */ `#version 300 es
precision highp float;
precision highp int;
in vec2 v_uv;
out vec4 o_color;
uniform sampler2D u_texture;
const vec3 LUMA = vec3(0.2126, 0.7152, 0.0722);
`;

/** Imagen de una capa con su giro de origen, sus ajustes de color y su opacidad. */
export const LAYER_FRAGMENT =
  HEADER +
  /* glsl */ `
uniform mat3 u_orientation;
uniform vec2 u_size;
uniform float u_opacity;
uniform bool u_shrink;
uniform bool u_adjust;
uniform float u_exposure;
uniform float u_contrast;
uniform float u_saturation;
uniform vec2 u_balance; // Temperatura y tinte.

vec3 toLinear(vec3 c) {
  return mix(c / 12.92, pow((c + 0.055) / 1.055, vec3(2.4)), step(0.04045, c));
}
vec3 toEncoded(vec3 c) {
  return mix(c * 12.92, 1.055 * pow(c, vec3(1.0 / 2.4)) - 0.055, step(0.0031308, c));
}

vec3 adjust(vec3 color) {
  // Exposición y balance de blancos equivalen a cambiar la luz: se calculan en lineal. ±1 son dos pasos.
  vec3 gain = exp2(vec3(2.0 * u_exposure)) *
    exp2(vec3(0.5 * u_balance.x, 0.0, -0.5 * u_balance.x)) *
    exp2(vec3(0.25, -0.5, 0.25) * u_balance.y);
  if (gain != vec3(1.0)) color = toEncoded(min(toLinear(color) * gain, 1.0));
  color = (color - 0.5) * (1.0 + u_contrast) + 0.5;
  color = mix(vec3(dot(color, LUMA)), color, 1.0 + u_saturation);
  return clamp(color, 0.0, 1.0);
}

vec4 read(vec2 uv) {
  return texture(u_texture, (u_orientation * vec3(clamp(uv, 0.0, 1.0), 1.0)).xy);
}

void main() {
  vec2 edge = clamp(min(v_uv, 1.0 - v_uv) * u_size + 0.5, 0.0, 1.0);
  vec4 color;
  if (u_shrink) {
    // Un píxel de salida abarca varios de origen: se promedian cuatro lecturas repartidas por él.
    vec2 dx = dFdx(v_uv) * 0.25;
    vec2 dy = dFdy(v_uv) * 0.25;
    color = (read(v_uv - dx - dy) + read(v_uv + dx - dy) + read(v_uv - dx + dy) + read(v_uv + dx + dy)) * 0.25;
  } else {
    color = read(v_uv);
  }
  if (u_adjust && color.a > 0.0) color.rgb = adjust(color.rgb / color.a) * color.a;
  o_color = color * (edge.x * edge.y * u_opacity);
}`;

/** Una dimensión del desenfoque gaussiano. */
export const BLUR_FRAGMENT =
  HEADER +
  /* glsl */ `
uniform vec2 u_step;
uniform float u_sigma;
void main() {
  int radius = int(ceil(u_sigma * 3.0));
  vec4 sum = texture(u_texture, v_uv);
  float total = 1.0;
  for (int i = 1; i <= radius; i++) {
    float weight = exp(-0.5 * float(i * i) / (u_sigma * u_sigma));
    sum += weight * (texture(u_texture, v_uv + u_step * float(i)) + texture(u_texture, v_uv - u_step * float(i)));
    total += 2.0 * weight;
  }
  o_color = sum / total;
}`;

export const VIGNETTE_FRAGMENT =
  HEADER +
  /* glsl */ `
uniform float u_amount;
void main() {
  vec4 color = texture(u_texture, v_uv);
  // 0 en el centro y 1 en las esquinas.
  float radius = length(v_uv - 0.5) * sqrt(2.0);
  o_color = vec4(color.rgb * (1.0 - u_amount * smoothstep(0.3, 1.0, radius)), color.a);
}`;

/** Con aritmética entera: el mismo grano en cualquier tarjeta gráfica. */
export const GRAIN_FRAGMENT =
  HEADER +
  /* glsl */ `
uniform float u_amount;
uniform vec2 u_cells;
uniform uint u_seed;
float random(ivec2 cell) {
  uvec3 v = uvec3(uvec2(cell + 1), u_seed) * 1664525u + 1013904223u;
  v.x += v.y * v.z; v.y += v.z * v.x; v.z += v.x * v.y;
  v ^= v >> 16u;
  v.x += v.y * v.z;
  return float(v.x >> 8u) / 16777215.0;
}
void main() {
  vec4 color = texture(u_texture, v_uv);
  vec2 position = v_uv * u_cells;
  ivec2 cell = ivec2(floor(position));
  vec2 f = smoothstep(0.0, 1.0, fract(position));
  float noise = mix(
    mix(random(cell), random(cell + ivec2(1, 0)), f.x),
    mix(random(cell + ivec2(0, 1)), random(cell + ivec2(1, 1)), f.x), f.y);
  vec3 grained = color.rgb + (noise - 0.5) * 0.5 * u_amount * color.a;
  o_color = vec4(clamp(grained, 0.0, color.a), color.a);
}`;

export const MONOCHROME_FRAGMENT =
  HEADER +
  /* glsl */ `
uniform float u_amount;
void main() {
  vec4 color = texture(u_texture, v_uv);
  o_color = vec4(mix(color.rgb, vec3(dot(color.rgb, LUMA)), u_amount), color.a);
}`;

/** Tipos: 0 fundido, 1 paso por negro, 2 cortinilla, 3 deslizamiento. Los dos últimos, hacia la izquierda. */
export const TRANSITION_FRAGMENT =
  HEADER +
  /* glsl */ `
uniform sampler2D u_to;
uniform int u_type;
uniform float u_progress;
void main() {
  if (u_type == 3) {
    float x = v_uv.x + u_progress;
    o_color = x < 1.0 ? texture(u_texture, vec2(x, v_uv.y)) : texture(u_to, vec2(x - 1.0, v_uv.y));
    return;
  }
  vec4 from = texture(u_texture, v_uv);
  vec4 to = texture(u_to, v_uv);
  if (u_type == 0) {
    o_color = mix(from, to, u_progress);
  } else if (u_type == 1) {
    vec3 color = u_progress < 0.5
      ? from.rgb * (1.0 - 2.0 * u_progress)
      : to.rgb * (2.0 * u_progress - 1.0);
    o_color = vec4(color, mix(from.a, to.a, u_progress));
  } else {
    o_color = v_uv.x < 1.0 - u_progress ? from : to;
  }
}`;
