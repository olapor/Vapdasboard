import { test } from '@playwright/test';
import { audioA, doc, image, media, seed, SP, track, video } from './aud-lib';
import { envelope, listen } from './sound';
import { pixel, seek, control, monitor } from './monitor-helpers';
const M = SP + '/m/';
test('A1 musica con 30 clips', async ({ page }) => {
  await listen(page);
  page.on('console', (m) => m.type() === 'error' && console.log('CONSOLE', m.text().slice(0, 200)));
  const n = 30; const ids = Array.from({ length: n }, (_, i) => 'v' + i);
  await seed(page, doc([audioA('music', 60), ...ids.map((id) => video(id, 1))], [
    track('A1', 'audio', 'A1', [media('m', 'music', 0, 60)]),
    track('V1', 'video', 'V1', ids.map((id, i) => media('c' + i, id, i * 0.5, 0.5)))]),
    { music: M + 'music.m4a', ...Object.fromEntries(ids.map((id) => [id, M + 'clip1s.mp4'])) });
  await page.waitForTimeout(1000);
  await control(page, 'Reproducir').click();
  const env = await envelope(page, 18);
  const t0 = env.find((p) => p.volume > 0.02)?.time ?? 0;
  const buckets = new Map<number, number[]>();
  for (const p of env) { const k = Math.floor(p.time - t0); buckets.set(k, [...(buckets.get(k) ?? []), p.volume]); }
  console.log([...buckets].map(([k, v]) => `${k}s:${(v.reduce((a, b) => a + b, 0) / v.length).toFixed(3)}`).join(' '));
  console.log('AVISO', await monitor(page).getByRole('alert').allTextContents());
});
test('A2 video de fondo con 30 clips encima', async ({ page }) => {
  const n = 30; const ids = Array.from({ length: n }, (_, i) => 'v' + i);
  await seed(page, doc([video('long', 60, false), ...ids.map((id) => video(id, 1, false))], [
    track('V1', 'video', 'V1', [media('m', 'long', 0, 60)]),
    track('V2', 'video', 'V2', ids.map((id, i) => media('c' + i, id, i * 0.5, 0.5, { transform: { x: .3, y: .3, scale: .2, rotation: 0, opacity: 1 } })))]),
    { long: M + 'long.mp4', ...Object.fromEntries(ids.map((id) => [id, M + 'clip1s.mp4'])) });
  await page.waitForTimeout(1000);
  await control(page, 'Reproducir').click();
  for (let i = 0; i < 9; i++) { await page.waitForTimeout(2000); console.log(await page.locator('[data-timecode]').textContent(), await pixel(page, .25, .25), await monitor(page).getByRole('alert').allTextContents()); }
});
test('A3 cuatro fotos de 12 MP', async ({ page }) => {
  page.on('console', (m) => m.type() === 'error' && console.log('CONSOLE', m.text().slice(0, 300)));
  page.on('pageerror', (e) => console.log('PAGEERROR', e.message));
  const ids = ['f0', 'f1', 'f2', 'f3'];
  const pos = [[-.25, -.25], [.25, -.25], [-.25, .25], [.25, .25]];
  await seed(page, doc(ids.map((id) => image(id, 4032, 3024)), ids.map((id, i) => track('V' + i, 'video', 'V' + (i + 1), [media('c' + i, id, 0, 5, { transform: { x: pos[i]![0], y: pos[i]![1], scale: .5, rotation: 0, opacity: 1 } })]))),
    Object.fromEntries(ids.map((id) => [id, M + 'photo.jpg'])));
  for (let i = 0; i < 4; i++) { await page.waitForTimeout(1500); console.log(await Promise.all(pos.map(([x, y]) => pixel(page, .5 + x!, .5 + y!)))); }
  await seek(page, '6:00'); await page.waitForTimeout(1500);
  console.log('a 6 s (vacio)', await pixel(page, .25, .25), await monitor(page).textContent());
  await page.screenshot({ path: SP + '/shots/a3.png' });
});
