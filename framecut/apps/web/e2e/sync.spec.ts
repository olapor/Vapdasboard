import { expect, test } from '@playwright/test';
import type { Page } from '@playwright/test';
import { control, withClips } from './monitor-helpers';

interface Probe {
  context: AudioContext;
  analyser: AnalyserNode;
}

/** Escucha lo que la aplicación manda a los altavoces, sin alterarlo. */
const listen = (page: Page) =>
  page.addInitScript(() => {
    const connect = AudioNode.prototype.connect;
    AudioNode.prototype.connect = function (this: AudioNode, ...args: unknown[]) {
      const [target] = args;
      if (target instanceof AudioDestinationNode) {
        const analyser = new AnalyserNode(this.context, { fftSize: 32768 });
        Reflect.apply(connect, this, [analyser]);
        Object.assign(window, { probe: { context: this.context, analyser } });
      }
      return Reflect.apply(connect, this, args) as AudioNode;
    } as typeof connect;
  });

test.beforeEach(async ({ page }) => listen(page));

test('imagen y sonido coinciden', async ({ page }) => {
  await withClips(page, 'claqueta.mp4');
  await control(page, 'Reproducir').click();
  // Instantes, según el reloj del sonido, en los que se enciende la imagen y empieza cada pitido.
  const { flashes, beeps, latency } = await page.evaluate(async () => {
    const canvas = document.querySelector<HTMLCanvasElement>('[data-editor-panel] canvas');
    const copy = new OffscreenCanvas(1, 1).getContext('2d', { willReadFrequently: true });
    if (!canvas || !copy) throw new Error('Sin lienzo');
    const probe = () => (window as unknown as { probe?: Probe }).probe;
    while (probe()?.context.state !== 'running') await new Promise(requestAnimationFrame);
    const { context, analyser } = probe()!;
    const flashes: number[] = [];
    const beeps: number[] = [];
    const samples = new Float32Array(analyser.fftSize);
    let lit = true;
    let heardAt = 0;
    const end = context.currentTime + 3.9;
    while (context.currentTime < end) {
      await new Promise(requestAnimationFrame);
      copy.drawImage(canvas, 0, 0, 1, 1);
      const bright = (copy.getImageData(0, 0, 1, 1).data[0] ?? 0) > 128;
      if (bright && !lit) flashes.push(context.currentTime);
      lit = bright;
      if (context.currentTime - heardAt < 0.3) continue;
      heardAt = context.currentTime;
      analyser.getFloatTimeDomainData(samples);
      let quiet = 0;
      samples.forEach((value, i) => {
        if (Math.abs(value) < 0.1) quiet++;
        else {
          const time = heardAt - (samples.length - i) / context.sampleRate;
          const known = beeps.some((beep) => Math.abs(beep - time) < 0.3);
          if (quiet > 4800 && !known) beeps.push(time);
          quiet = 0;
        }
      });
    }
    return { flashes, beeps, latency: context.outputLatency };
  });
  const offsets = beeps.flatMap((beep) => {
    const flash = flashes.find((time) => Math.abs(time - beep) < 0.4);
    return flash === undefined ? [] : [Math.round((flash - beep - latency) * 1000)];
  });
  console.log(`Imagen respecto al sonido (ms): ${offsets.join(', ')}; salida: ${latency * 1000}`);
  expect(offsets.length).toBeGreaterThanOrEqual(2);
  for (const offset of offsets) expect(Math.abs(offset)).toBeLessThan(80);
  // Entre pitidos pasa un segundo exacto: el sonido no se retrasa ni se corta.
  beeps.slice(1).forEach((beep, i) => expect(beep - (beeps[i] ?? 0)).toBeCloseTo(1, 2));
});

test('el sonido no tiene cortes, y silenciar funciona', async ({ page }) => {
  await withClips(page, 'h264-aac.mp4');
  await control(page, 'Reproducir').click();
  /** Volumen y mayor desviación respecto a un tono puro de 440 Hz: un hueco o un salto la dispara. */
  const hear = () =>
    page.evaluate(() => {
      const { probe } = window as unknown as { probe: Probe };
      const x = new Float32Array(16384);
      probe.analyser.fftSize = 16384;
      probe.analyser.getFloatTimeDomainData(x);
      const k = 2 * Math.cos((2 * Math.PI * 440) / probe.context.sampleRate);
      let click = 0;
      let peak = 0;
      for (let i = 2; i < x.length; i++) {
        const [a = 0, b = 0, c = 0] = [x[i - 2], x[i - 1], x[i]];
        click = Math.max(click, Math.abs(c - k * b + a));
        peak = Math.max(peak, Math.abs(c));
      }
      return { click, peak };
    });
  await page.waitForTimeout(700);
  const heard = [await hear()];
  for (let i = 0; i < 3; i++) {
    await page.waitForTimeout(250);
    heard.push(await hear());
  }
  for (const { click, peak } of heard) {
    expect(peak).toBeGreaterThan(0.05);
    expect(click / peak).toBeLessThan(0.02);
  }
  await control(page, 'Silenciar el monitor').click();
  await page.waitForTimeout(450);
  expect((await hear()).peak).toBeLessThan(0.002);
  await control(page, 'Activar el sonido del monitor').click();

  // Silenciar la pista también, sin parar la reproducción.
  await control(page, 'Ir al principio').click();
  await expect.poll(async () => (await hear()).peak, { timeout: 5000 }).toBeGreaterThan(0.05);
  await page.getByRole('button', { name: 'Opciones de la pista V1' }).click();
  await page.getByRole('menuitemcheckbox', { name: 'Silenciar' }).click();
  await page.waitForTimeout(700);
  await expect(control(page, 'Pausar')).toBeVisible();
  expect((await hear()).peak).toBeLessThan(0.002);
});
