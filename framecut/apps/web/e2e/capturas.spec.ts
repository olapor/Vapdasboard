import { execFileSync } from 'node:child_process';
import { mkdirSync, mkdtempSync, rmSync } from 'node:fs';
import { tmpdir } from 'node:os';
import path from 'node:path';
import { test } from '@playwright/test';
import type { Browser, Page } from '@playwright/test';
import { createProject, saved } from './helpers';

/*
 * Capturas de la página de presentación (`public/inicio`). No es una prueba: se ejecuta a mano, con
 * `pnpm capturas`, cuando cambia el aspecto del editor. Todo sale de la aplicación compilada; los paisajes
 * se dibujan aquí para no usar material de nadie.
 */
test.skip(!process.env.CAPTURAS, 'Solo con `pnpm capturas`');
test.setTimeout(180_000);

const OUTPUT = path.join(import.meta.dirname, '../public/inicio');
const PALETTES = {
  Noche: ['#171c3d', '#4a4f8a', '#2a2c5c', '#191a3b', '#0c0c1c'],
  Costa: ['#7fb7d8', '#e9f1ea', '#3f7f9c', '#22566f', '#12303f'],
  Amanecer: ['#f6a05a', '#fbe3b0', '#c65b4e', '#7a3550', '#331d38'],
};
const ffmpeg = (cwd: string, args: string) =>
  execFileSync('ffmpeg', ['-v', 'error', '-y', ...args.split(' ')], { cwd });

async function drawLandscapes(browser: Browser, folder: string) {
  const page = await browser.newPage({ viewport: { width: 1920, height: 1080 } });
  await page.setContent(
    '<style>body{margin:0}</style><canvas width="1920" height="1080"></canvas>',
  );
  for (const [name, colors] of Object.entries(PALETTES)) {
    await page.evaluate((palette) => {
      const context = document.querySelector('canvas')!.getContext('2d')!;
      const [top = '', bottom = '', ...hills] = palette;
      const sky = context.createLinearGradient(0, 0, 0, 800);
      sky.addColorStop(0, top);
      sky.addColorStop(1, bottom);
      context.fillStyle = sky;
      context.fillRect(0, 0, 1920, 1080);
      context.fillStyle = bottom;
      context.beginPath();
      context.arc(1330, 430, 120, 0, 7);
      context.fill();
      hills.forEach((color, layer) => {
        context.fillStyle = color;
        context.beginPath();
        context.moveTo(0, 1080);
        for (let x = 0; x <= 1920; x += 8) {
          const wave =
            Math.sin(x / (330 - layer * 60) + layer * 2) * 70 + Math.sin(x / 140 + layer * 5) * 22;
          context.lineTo(x, 610 + layer * 145 + wave);
        }
        context.lineTo(1920, 1080);
        context.fill();
      });
    }, colors);
    await page.screenshot({ path: path.join(folder, `${name}.png`) });
    ffmpeg(
      folder,
      `-loop 1 -i ${name}.png -vf zoompan=z=1+on*0.0004:d=1:s=1920x1080:fps=25,format=yuv420p -t 9 -c:v libx264 -preset veryfast -crf 18 ${name}.mp4`,
    );
  }
  await page.close();
  const beat = '0.5*sin(2*PI*(110+55*floor(mod(t\\,4)))*t)*exp(-3*mod(t\\,0.5))';
  ffmpeg(folder, `-f lavfi -i aevalsrc=${beat}:d=20:s=48000 -c:a aac Ritmo.m4a`);
}

type Clip = { x: number; y: number; width: number; height: number };

async function shoot(page: Page, name: string, clip?: Clip) {
  const png = path.join(OUTPUT, `${name}.png`);
  await page.screenshot({ path: png, ...(clip && { clip }) });
  ffmpeg(OUTPUT, `-i ${name}.png -c:v libwebp -quality 82 ${name}.webp`);
  rmSync(png);
}

async function edit(page: Page, folder: string) {
  await createProject(page, 'Tres paisajes');
  const names = [...Object.keys(PALETTES).map((name) => `${name}.mp4`), 'Ritmo.m4a'];
  await page
    .locator('input[type="file"]')
    .setInputFiles(names.map((name) => path.join(folder, name)));
  for (const name of names) {
    await page.getByRole('button', { name: `Añadir ${name} a la timeline` }).click();
  }
  await saved(page);
}

test('capturas', async ({ browser, baseURL }) => {
  mkdirSync(OUTPUT, { recursive: true });
  const folder = mkdtempSync(path.join(tmpdir(), 'framecut-capturas-'));
  await drawLandscapes(browser, folder);
  const common = { baseURL: baseURL ?? '', locale: 'es-ES', deviceScaleFactor: 2 };

  const page = await browser.newPage({ ...common, viewport: { width: 1360, height: 820 } });
  await edit(page, folder);
  await page.getByRole('textbox', { name: 'Posición del cabezal' }).fill('00:00:02:00');
  await page.keyboard.press('Enter');
  await page.getByRole('button', { name: 'Añadir pista o texto' }).click();
  await page.getByRole('menuitem', { name: 'Título', exact: true }).click();
  await page.getByRole('textbox', { name: 'Contenido' }).fill('Tres paisajes');
  await saved(page);
  await page.getByRole('button', { name: 'Ver todo' }).click();
  await page.waitForTimeout(2500);
  await shoot(page, 'editor');
  await page.getByRole('banner').getByRole('button', { name: 'Exportar' }).click();
  await page.waitForTimeout(1500);
  await shoot(page, 'exportar', { x: 330, y: 150, width: 700, height: 520 });

  const phone = await browser.newPage({
    ...{ ...common, viewport: { width: 390, height: 780 }, hasTouch: true, isMobile: true },
  });
  await edit(phone, folder);
  await phone.getByRole('tab', { name: 'Timeline' }).click();
  await phone.waitForTimeout(2500);
  await shoot(phone, 'movil');
  rmSync(folder, { recursive: true });
});
