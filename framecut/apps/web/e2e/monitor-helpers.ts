import { expect } from '@playwright/test';
import type { Page } from '@playwright/test';
import { createProject, importFiles, openTab } from './helpers';

export const monitor = (page: Page) => page.locator('[data-editor-panel="monitor"]');
export const timecode = (page: Page) => page.locator('[data-timecode]');
export const position = (page: Page) => page.getByLabel('Posición del cabezal');
export const control = (page: Page, name: string) =>
  monitor(page).getByRole('button', { name, exact: true });

export type Rgb = [number, number, number];

/** Color real del lienzo en una posición dada como fracción del ancho y del alto. */
export const pixel = (page: Page, x = 0.5, y = 0.5) =>
  monitor(page)
    .locator('canvas')
    .evaluate(
      (canvas: HTMLCanvasElement, [px, py]) => {
        const copy = new OffscreenCanvas(canvas.width, canvas.height).getContext('2d');
        copy?.drawImage(canvas, 0, 0);
        const { data } = copy!.getImageData(
          Math.floor(px * canvas.width),
          Math.floor(py * canvas.height),
          1,
          1,
        );
        return [data[0], data[1], data[2]] as [number, number, number];
      },
      [x, y] as const,
    );

export async function seek(page: Page, time: string) {
  await position(page).fill(time);
  await position(page).press('Enter');
}

/** Proyecto con estos archivos uno detrás de otro y el cabezal al principio. */
export async function withClips(page: Page, ...files: string[]) {
  await createProject(page, 'Monitor');
  await importFiles(page, ...files);
  for (const name of files) {
    await page.getByRole('button', { name: `Añadir ${name} a la timeline` }).click();
  }
  await openTab(page, 'Timeline');
  await expect(page.locator('[data-clip-id]')).toHaveCount(files.length);
  await seek(page, '0');
}
