import { execFileSync } from 'node:child_process';
import { mkdirSync, rmSync } from 'node:fs';
import path from 'node:path';
import { test } from '@playwright/test';
import type { Page } from '@playwright/test';

/*
 * Capturas de la página de presentación (`public/inicio`). No es una prueba: se ejecuta a mano, con
 * `pnpm capturas`, cuando cambia el aspecto del editor. Todo sale de la aplicación compilada
 * y de su proyecto de ejemplo, que es material propio.
 */
test.skip(!process.env.CAPTURAS, 'Solo con `pnpm capturas`');
test.setTimeout(180_000);

const OUTPUT = path.join(import.meta.dirname, '../public/inicio');
const ffmpeg = (cwd: string, args: string) =>
  execFileSync('ffmpeg', ['-v', 'error', '-y', ...args.split(' ')], { cwd });

type Clip = { x: number; y: number; width: number; height: number };

async function shoot(page: Page, name: string, clip?: Clip) {
  const png = path.join(OUTPUT, `${name}.png`);
  await page.screenshot({ path: png, ...(clip && { clip }) });
  ffmpeg(OUTPUT, `-i ${name}.png -c:v libwebp -quality 82 ${name}.webp`);
  rmSync(png);
}

test('capturas', async ({ browser, baseURL }) => {
  mkdirSync(OUTPUT, { recursive: true });
  const common = { baseURL: baseURL ?? '', locale: 'es-ES', deviceScaleFactor: 2 };

  // El proyecto de ejemplo enseña de una vez vídeo, texto, transiciones y música.
  const open = async (target: Page) => {
    await target.goto('/');
    await target.getByRole('button', { name: 'Probar con un ejemplo' }).click();
    await target.waitForURL(/\/editor\//);
    await target.waitForTimeout(3000);
  };
  const page = await browser.newPage({ ...common, viewport: { width: 1360, height: 820 } });
  await open(page);
  await page.getByRole('textbox', { name: 'Posición del cabezal' }).fill('00:00:02:00');
  await page.keyboard.press('Enter');
  await page.getByRole('tab', { name: 'Efectos' }).click();
  await page.locator('[data-clip-id]').first().click();
  await page.waitForTimeout(2500);
  await shoot(page, 'editor');
  await page.getByRole('banner').getByRole('button', { name: 'Exportar' }).click();
  await page.waitForTimeout(1500);
  await shoot(page, 'exportar', { x: 330, y: 150, width: 700, height: 520 });

  const phone = await browser.newPage({
    ...{ ...common, viewport: { width: 390, height: 780 }, hasTouch: true, isMobile: true },
  });
  await open(phone);
  await phone.waitForTimeout(2500);
  await shoot(phone, 'movil');
});
