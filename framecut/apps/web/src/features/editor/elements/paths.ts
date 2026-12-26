/** Trozo de un dibujo: un contorno SVG con su relleno y su borde. */
export interface Stroke {
  d: string;
  fill?: string;
  stroke?: string;
  width?: number;
}

/** Dibujo vectorial propio. El mismo dato sirve para la miniatura y para la imagen del vídeo. */
export interface Drawing {
  width: number;
  height: number;
  strokes: readonly Stroke[];
}

const n = (value: number) => Math.round(value * 100) / 100;

export const ellipse = (x: number, y: number, rx: number, ry = rx) =>
  `M${n(x - rx)} ${n(y)}A${rx} ${ry} 0 1 1 ${n(x + rx)} ${n(y)}A${rx} ${ry} 0 1 1 ${n(x - rx)} ${n(y)}Z`;

/** Estrella de puntas, o un polígono si los dos radios son iguales. */
export function star(x: number, y: number, points: number, outer: number, inner: number): string {
  const corners = Array.from({ length: points * 2 }, (_, index) => {
    const angle = (index * Math.PI) / points - Math.PI / 2;
    const radius = index % 2 === 0 ? outer : inner;
    return `${n(x + Math.cos(angle) * radius)} ${n(y + Math.sin(angle) * radius)}`;
  });
  return `M${corners.join('L')}Z`;
}

/** Corazón centrado de ancho `2 · size`. */
export function heart(x: number, y: number, size: number): string {
  const p = (dx: number, dy: number) => `${n(x + dx * size)} ${n(y + dy * size)}`;
  return `M${p(0, 0.92)}C${p(-0.5, 0.52)} ${p(-1, 0.16)} ${p(-1, -0.34)}C${p(-1, -0.72)} ${p(-0.72, -0.92)} ${p(-0.48, -0.92)}C${p(-0.24, -0.92)} ${p(-0.08, -0.78)} ${p(0, -0.58)}C${p(0.08, -0.78)} ${p(0.24, -0.92)} ${p(0.48, -0.92)}C${p(0.72, -0.92)} ${p(1, -0.72)} ${p(1, -0.34)}C${p(1, 0.16)} ${p(0.5, 0.52)} ${p(0, 0.92)}Z`;
}
