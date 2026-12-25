import { defineConfig } from 'vite';

/** Worker y CLI. El núcleo es TypeScript sin compilar, así que se incluye dentro. Vacía `dist`. */
export default defineConfig({
  ssr: { noExternal: true, external: ['pg', 'playwright-core'] },
  build: {
    ssr: true,
    outDir: 'dist',
    target: 'node22',
    rolldownOptions: { input: { worker: 'src/worker.ts', cli: 'src/cli.ts' } },
  },
});
