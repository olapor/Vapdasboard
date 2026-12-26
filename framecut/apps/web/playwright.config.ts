import { defineConfig, devices } from '@playwright/test';

const PORT = Number(process.env.E2E_PORT ?? 3210);

export default defineConfig({
  testDir: './e2e',
  // Necesitan la nube encendida: `playwright.nube.config.ts`.
  testIgnore: 'nube/**',
  fullyParallel: true,
  timeout: 15_000,
  forbidOnly: !!process.env.CI,
  reporter: 'list',
  use: { baseURL: `http://localhost:${PORT}`, locale: 'es-ES' },
  projects: [
    {
      name: 'escritorio',
      use: { ...devices['Desktop Chrome'], viewport: { width: 1440, height: 900 } },
    },
    {
      name: 'tablet',
      use: {
        ...devices['Desktop Chrome'],
        viewport: { width: 834, height: 1112 },
        hasTouch: true,
        isMobile: true,
      },
    },
    { name: 'movil', use: { ...devices['Pixel 7'] } },
  ],
  // Se prueba la compilación de producción, que es lo que recibe el usuario.
  webServer: {
    command: `pnpm start --port ${PORT}`,
    port: PORT,
    reuseExistingServer: false,
  },
});
