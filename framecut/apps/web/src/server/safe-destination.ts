const ALLOWED =
  /^\/(?:cuenta|planes|automatizar|canal|comunidad|panel|editor\/[0-9a-f]{8}(?:-[0-9a-f]{4}){3}-[0-9a-f]{12})?$/;

/**
 * Adónde ir después de entrar. Llega en la dirección, que cualquiera puede escribir en un enlace: solo se
 * admiten páginas conocidas de la propia web.
 */
export const safeDestination = (value: unknown): string =>
  typeof value === 'string' && ALLOWED.test(value) ? value : '/';
