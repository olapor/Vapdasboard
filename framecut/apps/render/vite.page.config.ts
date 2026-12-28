import { defineConfig } from 'vite';

/** La página que compone. Rutas relativas: se sirve bajo una dirección distinta en cada trabajo. */
export default defineConfig({
  root: 'src/page',
  base: './',
  build: {
    outDir: '../../dist/page',
    emptyOutDir: true,
    target: 'esnext',
    // Las fuentes van como archivos: la política de contenido no admite direcciones `data:`.
    assetsInlineLimit: 0,
    modulePreload: { polyfill: false },
  },
});
