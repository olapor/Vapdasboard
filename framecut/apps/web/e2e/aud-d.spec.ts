import { test } from '@playwright/test';
import { audioA, doc, image, media, S, seed, SP, stored, text, track, video } from './aud-lib';
import { createProject, fixture } from './helpers';
import { pixel, seek, control, monitor, timecode } from './monitor-helpers';
import { envelope, listen } from './sound';
const M = SP + '/m/';
const L = { long: M + 'long.mp4' };
for (const extra of [0, 2]) test('D10 volumen con ' + (extra + 1) + ' pistas', async ({ page }) => {
  await listen(page);
  await seed(page, doc([audioA('music', 60)], [track('A1', 'audio', 'A1', [media('m', 'music', 0, 60)]), ...Array.from({ length: extra }, (_, i) => track('B' + i, 'audio', 'A' + (i + 2), [media('n' + i, 'music', 0, 60, { audio: { volume: 0, fadeIn: 0, fadeOut: 0 } })]))]), { music: M + 'music.m4a' });
  await page.waitForTimeout(500);
  await page.locator('[data-clip-id="m"] button').first().click();
  const sl = page.getByRole('slider', { name: /Volumen/ }); await sl.scrollIntoViewIfNeeded(); const b = (await sl.boundingBox())!;
  await control(page, 'Reproducir').click(); await page.waitForTimeout(800);
  const env = envelope(page, 12); await page.waitForTimeout(1500);
  await page.mouse.move(b.x + b.width / 2, b.y + b.height / 2); await page.mouse.down();
  const t0 = Date.now(); let k = 0; while (Date.now() - t0 < 5000) { await page.mouse.move(b.x + b.width * (.5 + .1 * Math.sin(k++ / 10)), b.y + b.height / 2); await page.waitForTimeout(16); }
  await page.mouse.up();
  const e = await env; const m0 = e[0]!.time; let silent = 0; const spans: string[] = [];
  for (const p of e) if (p.volume < .01) { silent++; if (!spans.length || p.time - Number(spans.at(-1)!.split('-')[1]) > .06) spans.push(`${p.time}-${p.time}`); else spans[spans.length - 1] = spans.at(-1)!.split('-')[0] + '-' + p.time; }
  console.log('D10', extra + 1, 'pistas; movimientos', k, 'silencio s:', (silent * .025).toFixed(2), spans.map((s) => s.split('-').map((v) => (Number(v) - m0).toFixed(2)).join('-')).join(' '));
});
test('D7 arrastre desde boton', async ({ page }) => {
  await createProject(page, 'x');
  const cdp = await page.context().newCDPSession(page);
  const data = { items: [], files: [fixture('naranja.png')], dragOperationsMask: 1 };
  const ev = (type: any, x: number, y: number) => cdp.send('Input.dispatchDragEvent', { type, x, y, data });
  await page.evaluate(() => { (window as any).l = []; for (const t of ['dragenter', 'dragleave']) window.addEventListener(t, (e) => (window as any).l.push(t + ':' + (e.target as any).tagName + ':' + ((e.target as any).textContent ?? '').slice(0, 12) + ':' + (e.target as any).isConnected), true); });
  const b = (await page.getByRole('button', { name: 'Importar' }).boundingBox())!;
  await ev('dragEnter', b.x + 40, b.y + 10); await ev('dragOver', b.x + 40, b.y + 10); await page.waitForTimeout(250);
  await ev('dragOver', b.x + 40, b.y + 10); await page.waitForTimeout(100);
  await ev('dragOver', 700, 215); await page.waitForTimeout(100); await ev('dragOver', 720, 225); await page.waitForTimeout(100);
  console.log('D7', JSON.stringify(await page.evaluate(() => (window as any).l)));
});
