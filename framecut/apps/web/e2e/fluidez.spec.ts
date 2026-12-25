import { expect, test } from '@playwright/test';
import { control, pixel, seek, timecode } from './monitor-helpers';
import { createProject, importFiles, openInspector, openTab } from './helpers';

/**
 * Medición, no prueba: el resultado depende del equipo. Con `E2E_PERF=1` cuenta las imágenes
 * distintas que llegan a la pantalla con dos pistas de 1080p a 30 fps.
 */
test('fluidez con dos pistas de 1080p30', async ({ page }, info) => {
  test.skip(!process.env.E2E_PERF || info.project.name !== 'escritorio');
  test.setTimeout(45_000);
  await createProject(page, 'Fluidez');
  await openInspector(page);
  await page.getByLabel('Fotogramas por segundo').selectOption('30/1');
  await importFiles(page, 'hd30.mp4');
  const add = page.getByRole('button', { name: 'Añadir hd30.mp4 a la timeline' });
  await add.click();
  await openTab(page, 'Timeline');
  await page.getByRole('button', { name: 'Opciones de la pista V1' }).click();
  await page.getByRole('menuitemcheckbox', { name: 'Bloquear' }).click();
  await page.getByRole('button', { name: 'Añadir pista' }).click();
  await page.getByRole('menuitem', { name: 'Pista de vídeo' }).click();
  await add.click();
  await expect(page.locator('[data-clip-id]')).toHaveCount(2);
  await seek(page, '0');
  await expect.poll(async () => Math.max(...(await pixel(page, 0.2, 0.5)))).toBeGreaterThan(100);

  // Se cuenta dentro del Worker: leer los píxeles desde la página ya frenaría la reproducción.
  for (const worker of page.workers()) {
    await worker.evaluate(() => {
      const paints: number[] = [];
      Object.assign(self, { paints });
      const { clear } = WebGL2RenderingContext.prototype;
      WebGL2RenderingContext.prototype.clear = function (mask) {
        paints.push(performance.now());
        clear.call(this, mask);
      };
    });
  }
  await control(page, 'Reproducir').click();
  await expect.poll(() => timecode(page).textContent()).not.toBe('00:00:00:00');
  await page.waitForTimeout(5000);
  const lists = await Promise.all(
    page
      .workers()
      .map((worker) => worker.evaluate(() => (self as unknown as { paints: number[] }).paints)),
  );
  const paints = lists.find((list) => list.length > 0) ?? [];
  const recent = paints.filter((time) => time > (paints.at(-1) ?? 0) - 4500);
  const gaps = recent.slice(1).map((time, i) => time - (recent[i] ?? 0));
  const result = {
    imagenesPorSegundo: Math.round(recent.length / 0.45) / 10,
    mayorEsperaMs: Math.round(Math.max(...gaps)),
  };
  console.log(result);
  expect(result.imagenesPorSegundo).toBeGreaterThan(0);
});
