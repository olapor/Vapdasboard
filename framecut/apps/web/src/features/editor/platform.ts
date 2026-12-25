/** Solo decide qué tecla modificadora se usa y se muestra. */
export function isMac(): boolean {
  return /mac|iphone|ipad/i.test(navigator.userAgent);
}
