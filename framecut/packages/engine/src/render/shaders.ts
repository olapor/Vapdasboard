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

/** Imagen de una capa con su giro de origen, su encuadre, el color que se quita, sus ajustes y su opacidad. */
export const LAYER_FRAGMENT =
  HEADER +
  /* glsl */ `
uniform mat3 u_orientation;
uniform vec2 u_inset; // Medio píxel de la imagen por el lado recortado, para no mezclar el de fuera.
uniform vec2 u_size;
uniform float u_opacity;
uniform bool u_shrink;
uniform bool u_adjust;
uniform float u_exposure;
uniform float u_contrast;
uniform float u_saturation;
uniform vec2 u_balance; // Temperatura y tinte.
uniform vec2 u_tones; // Altas luces y sombras.
uniform bool u_curved;
uniform sampler2D u_curves;
uniform float u_lutAmount;
uniform float u_lutSize;
uniform highp sampler3D u_lut;
uniform float u_radius; // Píxeles.
uniform bool u_key;
uniform vec3 u_keyColor;
uniform vec2 u_keyRange; // Tolerancia y suavizado.
uniform float u_spill;

vec3 toLinear(vec3 c) {
  return mix(c / 12.92, pow((c + 0.055) / 1.055, vec3(2.4)), step(0.04045, c));
}
vec3 toEncoded(vec3 c) {
  return mix(c * 12.92, 1.055 * pow(c, vec3(1.0 / 2.4)) - 0.055, step(0.0031308, c));
}

// Aclara u oscurece los tonos cercanos a 0 sin mover los extremos ni invertir el orden de ninguno.
float bend(float tone, float amount) {
  float weight = tone * pow(1.0 - tone, 3.0);
  return tone + weight * (amount > 0.0 ? 2.4 : 0.9) * amount;
}

vec3 adjustTones(vec3 color) {
  float luma = dot(color, LUMA);
  if (luma <= 0.0) return color;
  float shaped = bend(luma, u_tones.y);
  shaped = 1.0 - bend(1.0 - shaped, -u_tones.x);
  return color * (shaped / luma);
}

vec3 adjust(vec3 color) {
  // Exposición y balance de blancos equivalen a cambiar la luz: se calculan en lineal. ±1 son dos pasos.
  vec3 gain = exp2(vec3(2.0 * u_exposure)) *
    exp2(vec3(0.5 * u_balance.x, 0.0, -0.5 * u_balance.x)) *
    exp2(vec3(0.25, -0.5, 0.25) * u_balance.y);
  if (gain != vec3(1.0)) color = toEncoded(min(toLinear(color) * gain, 1.0));
  color = (color - 0.5) * (1.0 + u_contrast) + 0.5;
  color = mix(vec3(dot(color, LUMA)), color, 1.0 + u_saturation);
  color = clamp(color, 0.0, 1.0);
  if (u_tones != vec2(0.0)) color = clamp(adjustTones(color), 0.0, 1.0);
  return color;
}

vec3 applyCurves(vec3 color) {
  vec3 at = (color * 255.0 + 0.5) / 256.0;
  return vec3(
    texture(u_curves, vec2(at.r, 0.5)).r,
    texture(u_curves, vec2(at.g, 0.5)).g,
    texture(u_curves, vec2(at.b, 0.5)).b);
}

vec2 chromaOf(vec3 color, float luma) {
  return vec2((color.b - luma) / 1.8556, (color.r - luma) / 1.5748);
}

// Compara solo el tono y su intensidad, no la claridad: un fondo verde nunca está iluminado por igual.
vec4 removeKey(vec4 color) {
  vec3 straight = color.rgb / color.a;
  float luma = dot(straight, LUMA);
  vec2 chroma = chromaOf(straight, luma);
  vec2 key = chromaOf(u_keyColor, dot(u_keyColor, LUMA));
  float from = 0.5 * u_keyRange.x;
  float alpha = smoothstep(from, from + max(0.5 * u_keyRange.y, 0.001), distance(chroma, key));
  if (length(key) > 0.02) {
    vec2 direction = normalize(key);
    chroma -= direction * max(0.0, dot(chroma, direction)) * u_spill;
    straight.r = luma + 1.5748 * chroma.y;
    straight.b = luma + 1.8556 * chroma.x;
    straight.g = (luma - LUMA.r * straight.r - LUMA.b * straight.b) / LUMA.g;
  }
  return vec4(clamp(straight, 0.0, 1.0), 1.0) * (color.a * alpha);
}

float coverage() {
  if (u_radius <= 0.0) {
    vec2 edge = clamp(min(v_uv, 1.0 - v_uv) * u_size + 0.5, 0.0, 1.0);
    return edge.x * edge.y;
  }
  vec2 corner = abs(v_uv - 0.5) * u_size - 0.5 * u_size + u_radius;
  float outside = length(max(corner, 0.0)) + min(max(corner.x, corner.y), 0.0) - u_radius;
  return clamp(0.5 - outside, 0.0, 1.0);
}

vec4 read(vec2 uv) {
  return texture(u_texture, (u_orientation * vec3(clamp(uv, u_inset, 1.0 - u_inset), 1.0)).xy);
}

void main() {
  vec4 color;
  if (u_shrink) {
    // Un píxel de salida abarca varios de origen: se promedian cuatro lecturas repartidas por él.
    vec2 dx = dFdx(v_uv) * 0.25;
    vec2 dy = dFdy(v_uv) * 0.25;
    color = (read(v_uv - dx - dy) + read(v_uv + dx - dy) + read(v_uv - dx + dy) + read(v_uv + dx + dy)) * 0.25;
  } else {
    color = read(v_uv);
  }
  if (u_key && color.a > 0.0) color = removeKey(color);
  if (u_adjust && color.a > 0.0) color.rgb = adjust(color.rgb / color.a) * color.a;
  if (u_curved && color.a > 0.0) color.rgb = applyCurves(color.rgb / color.a) * color.a;
  if (u_lutAmount > 0.0 && color.a > 0.0) {
    vec3 straight = clamp(color.rgb / color.a, 0.0, 1.0);
    // Los puntos de la tabla están en el centro de cada celda.
    vec3 graded = texture(u_lut, (straight * (u_lutSize - 1.0) + 0.5) / u_lutSize).rgb;
    color.rgb = mix(straight, graded, u_lutAmount) * color.a;
  }
  o_color = color * (coverage() * u_opacity);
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

/** Con aritmética entera: el mismo resultado en cualquier tarjeta gráfica. */
const RANDOM = /* glsl */ `
uniform uint u_seed;
float random(ivec2 cell) {
  uvec3 v = uvec3(uvec2(cell + 1), u_seed) * 1664525u + 1013904223u;
  v.x += v.y * v.z; v.y += v.z * v.x; v.z += v.x * v.y;
  v ^= v >> 16u;
  v.x += v.y * v.z;
  return float(v.x >> 8u) / 16777215.0;
}`;

export const GRAIN_FRAGMENT =
  HEADER +
  RANDOM +
  /* glsl */ `
uniform float u_amount;
uniform vec2 u_cells;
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

/** Resta el promedio de los vecinos. `u_step` es su distancia, que crece con el tamaño de la imagen. */
export const SHARPEN_FRAGMENT =
  HEADER +
  /* glsl */ `
uniform float u_amount;
uniform vec2 u_step;
void main() {
  vec4 color = texture(u_texture, v_uv);
  vec3 around = 0.25 * (
    texture(u_texture, v_uv + vec2(u_step.x, 0.0)).rgb + texture(u_texture, v_uv - vec2(u_step.x, 0.0)).rgb +
    texture(u_texture, v_uv + vec2(0.0, u_step.y)).rgb + texture(u_texture, v_uv - vec2(0.0, u_step.y)).rgb);
  o_color = vec4(clamp(color.rgb + 2.5 * u_amount * (color.rgb - around), 0.0, color.a), color.a);
}`;

/** Suma a la imagen sus zonas claras desenfocadas. */
export const GLOW_FRAGMENT =
  HEADER +
  /* glsl */ `
uniform sampler2D u_soft;
uniform float u_amount;
void main() {
  vec4 color = texture(u_texture, v_uv);
  vec3 soft = texture(u_soft, v_uv).rgb;
  soft *= smoothstep(0.25, 0.85, dot(soft, LUMA)) * u_amount;
  o_color = vec4(min(color.rgb + soft - color.rgb * soft, color.a), color.a);
}`;

/** Cada celda toma el promedio de lo que cubre, leído de la versión reducida de ese tamaño. */
export const PIXELATE_FRAGMENT =
  HEADER +
  /* glsl */ `
uniform vec2 u_cells;
uniform float u_level;
void main() {
  vec2 cell = (floor((v_uv - 0.5) * u_cells + 0.5)) / u_cells + 0.5;
  o_color = textureLod(u_texture, clamp(cell, 0.0, 1.0), u_level);
}`;

/** Separa los canales desde el centro, como una lente barata. */
export const ABERRATION_FRAGMENT =
  HEADER +
  /* glsl */ `
uniform float u_amount;
void main() {
  vec2 shift = (v_uv - 0.5) * 0.05 * u_amount;
  vec4 red = texture(u_texture, v_uv - shift);
  vec4 green = texture(u_texture, v_uv);
  vec4 blue = texture(u_texture, v_uv + shift);
  o_color = vec4(red.r, green.g, blue.b, max(green.a, max(red.a, blue.a)));
}`;

/** Franjas desplazadas y canales separados, que cambian varias veces por segundo. */
export const GLITCH_FRAGMENT =
  HEADER +
  RANDOM +
  /* glsl */ `
uniform float u_amount;
vec4 read(float x) {
  return x < 0.0 || x > 1.0 ? vec4(0.0) : texture(u_texture, vec2(x, v_uv.y));
}
void main() {
  int thin = int(v_uv.y * 45.0);
  int wide = int(v_uv.y * 7.0 + random(ivec2(0, 0)));
  float shift = 0.0;
  if (random(ivec2(1, wide)) < 0.55 * u_amount) shift += random(ivec2(2, wide)) - 0.5;
  if (random(ivec2(3, thin)) < 0.3 * u_amount) shift += random(ivec2(4, thin)) - 0.5;
  shift *= 0.25 * u_amount;
  float split = 0.02 * u_amount * (0.4 + random(ivec2(5, 0)));
  vec4 red = read(v_uv.x + shift + split);
  vec4 green = read(v_uv.x + shift);
  vec4 blue = read(v_uv.x + shift - split);
  o_color = vec4(red.r, green.g, blue.b, max(green.a, max(red.a, blue.a)));
}`;

/**
 * Mezcla una capa con el fondo, que es opaco. Admite dos modos a la vez para que una transición entre
 * clips con modos distintos pase de uno a otro sin saltos.
 */
export const BLEND_FRAGMENT =
  HEADER +
  /* glsl */ `
uniform sampler2D u_layer;
uniform int u_from;
uniform int u_to;
uniform float u_progress;

vec3 blend(int mode, vec3 b, vec3 s) {
  vec3 dark = 2.0 * b * s;
  vec3 light = 1.0 - 2.0 * (1.0 - b) * (1.0 - s);
  switch (mode) {
    case 1: return b * s;
    case 2: return min(b, s);
    case 3: return mix(1.0 - min(vec3(1.0), (1.0 - b) / max(s, 1e-4)), vec3(1.0), step(1.0, b));
    case 4: return b + s - b * s;
    case 5: return max(b, s);
    case 6: return min(b + s, 1.0);
    case 7: return mix(min(vec3(1.0), b / max(1.0 - s, 1e-4)), vec3(0.0), step(b, vec3(0.0)));
    case 8: return mix(light, dark, step(b, vec3(0.5)));
    case 9: {
      vec3 root = mix(sqrt(b), ((16.0 * b - 12.0) * b + 4.0) * b, step(b, vec3(0.25)));
      return mix(b + (2.0 * s - 1.0) * (root - b), b - (1.0 - 2.0 * s) * b * (1.0 - b), step(s, vec3(0.5)));
    }
    case 10: return mix(light, dark, step(s, vec3(0.5)));
    case 11: return abs(b - s);
    default: return s;
  }
}

void main() {
  vec3 backdrop = texture(u_texture, v_uv).rgb;
  vec4 layer = texture(u_layer, v_uv);
  vec3 color = layer.a > 0.0 ? min(layer.rgb / layer.a, 1.0) : vec3(0.0);
  vec3 mixed = mix(blend(u_from, backdrop, color), blend(u_to, backdrop, color), u_progress);
  o_color = vec4(mix(backdrop, mixed, layer.a), 1.0);
}`;

/**
 * Tipos: 0 fundido, 1 paso por un color, 2 cortinilla, 3 deslizar las dos, 4 cubrir con la nueva,
 * 5 zoom, 6 círculo y 7 reloj. `u_direction` es hacia dónde se avanza en los que tienen sentido.
 */
export const TRANSITION_FRAGMENT =
  HEADER +
  /* glsl */ `
uniform sampler2D u_to;
uniform vec2 u_size;
uniform int u_type;
uniform vec2 u_direction;
uniform vec3 u_through;
uniform float u_progress;

vec2 scaled(float factor) { return (v_uv - 0.5) / factor + 0.5; }
bool inside(vec2 uv) { return all(greaterThanEqual(uv, vec2(0.0))) && all(lessThan(uv, vec2(1.0))); }

void main() {
  vec4 from = texture(u_texture, v_uv);
  vec4 to = texture(u_to, v_uv);
  if (u_type == 0) {
    o_color = mix(from, to, u_progress);
  } else if (u_type == 1) {
    vec3 color = u_progress < 0.5
      ? mix(from.rgb, u_through * from.a, 2.0 * u_progress)
      : mix(u_through * to.a, to.rgb, 2.0 * u_progress - 1.0);
    o_color = vec4(color, mix(from.a, to.a, u_progress));
  } else if (u_type == 2) {
    float position = dot(v_uv - 0.5, u_direction) + 0.5;
    o_color = position > u_progress ? from : to;
  } else if (u_type == 3 || u_type == 4) {
    vec2 moved = v_uv - u_direction * u_progress;
    vec2 entering = moved + u_direction;
    if (u_type == 3) {
      o_color = inside(moved) ? texture(u_texture, moved) : texture(u_to, entering);
    } else {
      o_color = inside(entering) ? texture(u_to, entering) : from;
    }
  } else if (u_type == 5) {
    // La primera se acerca mientras se va y la segunda termina de acercarse: nunca se ven sus bordes.
    float weight = smoothstep(0.25, 0.75, u_progress);
    o_color = mix(
      texture(u_texture, scaled(1.0 + u_progress * u_progress)),
      texture(u_to, scaled(1.0 + 0.6 * (1.0 - u_progress) * (1.0 - u_progress))), weight);
  } else {
    vec2 offset = (v_uv - 0.5) * u_size;
    float radius = length(offset);
    float edge = u_type == 6
      ? u_progress * 0.5 * length(u_size) - radius
      : (u_progress - fract(atan(offset.x, -offset.y) / 6.28318530718)) * 6.28318530718 * radius;
    o_color = mix(from, to, clamp(edge + 0.5, 0.0, 1.0));
  }
}`;
