/** Ocupa en el servidor el sitio de lo que solo funciona en el navegador. Ver `next.config.ts`. */
export function registerAacEncoder(): never {
  throw new Error('El codificador de sonido solo existe en el navegador');
}
