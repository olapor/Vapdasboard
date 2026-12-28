import { defineConfig } from 'vitest/config';

export default defineConfig({
  test: {
    globalSetup: './test/postgres/global-setup.ts',
    // Los otros paquetes prueban vídeo a la vez, y son sensibles al tiempo.
    maxWorkers: 2,
    testTimeout: 20_000,
    hookTimeout: 30_000,
  },
});
