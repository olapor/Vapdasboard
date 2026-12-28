import { expect } from '@playwright/test';
import type { Page, TestInfo } from '@playwright/test';

export const dialog = (page: Page) => page.getByRole('dialog');
export const exportButton = (page: Page) =>
  page.getByRole('banner').getByRole('button', { name: /Export|Vídeo listo/ });

/** El cuadro del sistema no se puede manejar desde una prueba: sin él se usa el archivo temporal. */
export const withoutPicker = (page: Page) =>
  page.addInitScript(() => Reflect.deleteProperty(window, 'showSaveFilePicker'));

/**
 * Responde al cuadro de guardar con un archivo de verdad del almacén privado del navegador. Se
 * escribe por la misma vía que en el disco. `cancel` hace como que se cierra sin elegir.
 */
export const withPicker = (page: Page, answer: 'save' | 'cancel' = 'save') =>
  page.addInitScript((mode) => {
    const picker = async ({ suggestedName }: { suggestedName: string }) => {
      if (mode === 'cancel') throw new DOMException('', 'AbortError');
      const root = await navigator.storage.getDirectory();
      const folder = await root.getDirectoryHandle('disco', { create: true });
      return folder.getFileHandle(suggestedName, { create: true });
    };
    Object.assign(window, { showSaveFilePicker: picker });
  }, answer);

/** Archivos de una carpeta del almacén privado, con su tamaño. */
export const storedFiles = (page: Page, folder: 'exportaciones' | 'disco') =>
  page.evaluate(async (name) => {
    const root = await navigator.storage.getDirectory();
    const directory = await root.getDirectoryHandle(name).catch(() => undefined);
    const files: Record<string, number> = {};
    if (!directory) return files;
    for await (const handle of directory.values()) {
      if (handle instanceof FileSystemFileHandle) {
        files[handle.name] = (await handle.getFile()).size;
      }
    }
    return files;
  }, folder);

export interface ExportOptions {
  resolution?: RegExp | string;
  frameRate?: string;
  quality?: string;
  bitrate?: string;
}

/** Abre el diálogo, elige y empieza. */
export async function startExport(page: Page, options: ExportOptions = {}) {
  await exportButton(page).click();
  await chooseOptions(page, options);
  await dialog(page).getByRole('button', { name: 'Exportar', exact: true }).click();
}

export async function chooseOptions(page: Page, options: ExportOptions) {
  const form = dialog(page);
  const pick = async (label: string, wanted: RegExp | string | undefined) => {
    if (wanted === undefined) return;
    const option = form.getByLabel(label).locator('option', { hasText: wanted });
    await form.getByLabel(label).selectOption((await option.getAttribute('value')) ?? '');
  };
  await pick('Resolución', options.resolution);
  await pick('Fotogramas por segundo', options.frameRate);
  await pick('Calidad', options.quality);
  if (options.bitrate) await form.getByLabel('Bitrate de vídeo (Mb/s)').fill(options.bitrate);
}

/** Espera a que termine y guarda el vídeo como lo haría el usuario. */
export async function downloadExport(page: Page, info: TestInfo, timeout = 40_000) {
  const save = dialog(page).getByRole('button', { name: 'Guardar vídeo' });
  await expect(save).toBeVisible({ timeout });
  const downloading = page.waitForEvent('download');
  await save.click();
  const download = await downloading;
  const file = info.outputPath('descargado.mp4');
  await download.saveAs(file);
  return { file, name: download.suggestedFilename() };
}
