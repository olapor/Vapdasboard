import { defineConfig, devices } from '@playwright/test';

/** La misma aplicación compilada, con cuentas y nube encendidas. Ver `e2e/nube/start.ts`. */
const PORT = Number(process.env.E2E_NUBE_PORT ?? 3240);

export default defineConfig({
  testDir: './e2e/nube',
  fullyParallel: true,
  timeout: 30_000,
  forbidOnly: !!process.env.CI,
  reporter: 'list',
  use: { baseURL: `http://localhost:${PORT}`, locale: 'es-ES' },
  projects: [
    {
      name: 'escritorio',
      use: { ...devices['Desktop Chrome'], viewport: { width: 1440, height: 900 } },
    },
    { name: 'movil', use: { ...devices['Pixel 7'] }, testMatch: /(pantallas|ia)\.spec\.ts/ },
  ],
  webServer: {
    command: 'node --experimental-strip-types --no-warnings e2e/nube/start.ts',
    env: { E2E_PORT: String(PORT) },
    port: PORT,
    timeout: 240_000,
    reuseExistingServer: false,
    gracefulShutdown: { signal: 'SIGTERM', timeout: 10_000 },
  },
});
