import { expect, test } from '@playwright/test';
import { control, pixel, seek, timecode } from './monitor-helpers';
import { createProject, importFiles, openInspector, openTab } from './helpers';

/**
 * Medición, no prueba: el resultado depende del equipo. Con `E2E_PERF=1` cuenta las imágenes
 * distintas que llegan a la pantalla con dos pistas de 1080p a 30 fps.
 */
for (const scene of ['reducida', 'mezclada'] as const) {
  test(`fluidez con dos vídeos de 1080p30, ${scene}`, async ({ page }, info) => {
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
    if (scene === 'reducida') {
      // La de arriba, más pequeña: se ven las dos y hay que dibujar las dos.
      await page.locator('[data-clip-id]').first().getByRole('button').first().press('Enter');
      await openInspector(page);
      const scale = page.getByRole('textbox', { name: 'Escala (%)', exact: true });
      await scale.fill('60');
      await scale.press('Enter');
    }
    if (scene === 'mezclada') {
      // Medio transparente: además, cada píxel se mezcla.
      await page.locator('[data-clip-id]').first().getByRole('button').first().press('Enter');
      await openInspector(page);
      const opacity = page.getByRole('textbox', { name: 'Opacidad (%)', exact: true });
      await opacity.fill('50');
      await opacity.press('Enter');
    }
    await seek(page, '0');
    await expect.poll(async () => Math.max(...(await pixel(page, 0.2, 0.5)))).toBeGreaterThan(100);

    // Se cuenta dentro del Worker: leer los píxeles desde la página ya frenaría la reproducción.
    for (const worker of page.workers()) {
      await worker.evaluate(() => {
        // Una imagen cuenta si lleva fotogramas nuevos; repetir los mismos no es fluidez.
        const paints: { at: number; frames: string }[] = [];
        let frames: number[] = [];
        Object.assign(self, { paints });
        const { copyTo } = VideoFrame.prototype;
        VideoFrame.prototype.copyTo = function (...args) {
          frames.push(this.timestamp);
          return copyTo.apply(this, args);
        };
        const { clear } = WebGL2RenderingContext.prototype;
        WebGL2RenderingContext.prototype.clear = function (mask) {
          if (frames.length > 0) paints.push({ at: performance.now(), frames: frames.join() });
          frames = [];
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
        .map((worker) =>
          worker.evaluate(
            () => (self as unknown as { paints: { at: number; frames: string }[] }).paints,
          ),
        ),
    );
    const paints = lists.find((list) => list.length > 0) ?? [];
    const last = paints.at(-1)?.at ?? 0;
    const recent = paints.filter(({ at }) => at > last - 4500);
    const gaps = recent.slice(1).map(({ at }, i) => at - (recent[i]?.at ?? 0));
    const result = {
      imagenesPorSegundo: Math.round(new Set(recent.map(({ frames }) => frames)).size / 0.45) / 10,
      mayorEsperaMs: Math.round(Math.max(...gaps)),
      videosDibujados: recent.at(-1)?.frames.split(',').length,
    };
    if (process.env.E2E_SHOT) {
      await page.screenshot({ path: `${process.env.E2E_SHOT}/fluidez-${scene}.png` });
    }
    console.log(scene, result);
    expect(result.imagenesPorSegundo).toBeGreaterThan(0);
  });
}
