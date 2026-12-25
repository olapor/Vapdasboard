import { test } from '@playwright/test';
import { audioA, doc, image, media, S, seed, SP, stored, text, track, video } from './aud-lib';
import { createProject, fixture } from './helpers';
import { pixel, seek, control, monitor, timecode } from './monitor-helpers';
import { envelope, listen } from './sound';
const M = SP + '/m/';
const L = { long: M + 'long.mp4' };
test('C1 recarga control', async ({ page }) => {
  await page.addInitScript(() => { document.addEventListener('visibilitychange', () => localStorage.setItem('ev', (localStorage.getItem('ev') ?? '') + 'vis:' + document.visibilityState + ' ')); window.addEventListener('pagehide', () => localStorage.setItem('ev', (localStorage.getItem('ev') ?? '') + 'pagehide ')); });
  const res: string[] = [];
  for (const [delay, how] of [[300, 'reload'], [500, 'location'], [500, 'goto'], [500, 'close'], [900, 'reload']] as const) {
    await seed(page, doc([], [track('V1', 'video', 'V1', [])]), {});
    await page.evaluate(() => localStorage.removeItem('ev'));
    await page.waitForTimeout(500);
    const n = page.getByLabel('Nombre del proyecto'); const name = 'N' + Math.random();
    await n.fill(name); await n.press('Enter'); await page.waitForTimeout(delay);
    let q = page;
    if (how === 'reload') await page.keyboard.press('F5').then(() => page.reload());
    if (how === 'location') await page.evaluate(() => { location.reload(); }).catch(() => 0);
    if (how === 'goto') await page.goto('/');
    if (how === 'close') { q = await page.context().newPage(); await page.close({ runBeforeUnload: true }); await q.goto('/'); }
    await q.waitForTimeout(1500);
    res.push(`${how}+${delay}ms:${(await stored(q)).document.name === name ? 'ok' : 'PERDIDO'} [${await q.evaluate(() => localStorage.getItem('ev'))}]`); page = q;
  }
  console.log('C1', res.join('\n   '));
});
test('C7 control arrastre', async ({ page }) => {
  await createProject(page, 'x');
  const cdp = await page.context().newCDPSession(page);
  const data = { items: [], files: [fixture('naranja.png')], dragOperationsMask: 1 };
  const ev = (type: any, x: number, y: number) => cdp.send('Input.dispatchDragEvent', { type, x, y, data });
  const hint = () => page.getByText('Suelta los archivos para importarlos').count();
  await ev('dragEnter', 700, 200); await ev('dragOver', 700, 200); await page.waitForTimeout(200); const a = await hint();
  await ev('dragCancel', 0, 0); await page.waitForTimeout(400); console.log('C7 solo monitor', a, await hint());
  await page.evaluate(() => { (window as any).l = []; for (const t of ['dragenter', 'dragleave']) window.addEventListener(t, (e) => (window as any).l.push(t + ':' + (e.target as any).tagName + ':' + ((e.target as any).className ?? '').slice(0, 25))); });
  await ev('dragEnter', 140, 215); await ev('dragOver', 140, 215); await page.waitForTimeout(200); await ev('dragOver', 700, 215); await page.waitForTimeout(100); await ev('dragCancel', 0, 0); await page.waitForTimeout(300);
  console.log('C7 biblioteca->monitor->fuera', await hint(), await page.evaluate(() => (window as any).l));
  await page.screenshot({ path: SP + '/shots/c7.png' });
  const e = await hint(); await page.mouse.click(700, 300); await page.keyboard.press('Escape'); await page.waitForTimeout(200); console.log('C7 sigue tras clic y Esc', await hint(), e);
});
test('C10 volumen arrastrado mientras suena', async ({ page }) => {
  await listen(page);
  const n = 8;
  await seed(page, doc([audioA('music', 60)], [track('A1', 'audio', 'A1', [media('m', 'music', 0, 60)]), ...Array.from({ length: n }, (_, i) => track('B' + i, 'audio', 'A' + (i + 2), [media('n' + i, 'music', 0, 60, { audio: { volume: 0, fadeIn: 0, fadeOut: 0 } })]))]), { music: M + 'music.m4a' });
  await page.waitForTimeout(500);
  await page.locator('[data-clip-id="m"] button').first().click();
  const sl = page.getByRole('slider', { name: /Volumen/ }); await sl.scrollIntoViewIfNeeded(); const b = (await sl.boundingBox())!;
  await control(page, 'Reproducir').click(); await page.waitForTimeout(800);
  const env = envelope(page, 10); await page.waitForTimeout(1500);
  await page.mouse.move(b.x + b.width / 2, b.y + b.height / 2); await page.mouse.down();
  const t0 = Date.now(); let k = 0; while (Date.now() - t0 < 5000) { await page.mouse.move(b.x + b.width * (.5 + .1 * Math.sin(k++ / 10)), b.y + b.height / 2); await page.waitForTimeout(16); }
  await page.mouse.up();
  const e = await env; const m0 = e[0]!.time; const buckets = new Map<number, number>();
  for (const p of e) { const q = Math.floor((p.time - m0) * 4) / 4; buckets.set(q, Math.min(buckets.get(q) ?? 9, p.volume)); }
  console.log('C10 movimientos', k, [...buckets].map(([t, v]) => t + ':' + v.toFixed(2)).join(' '));
});
test('C11 textos', async ({ page }) => {
  const url = 'https://www.ejemplo.com/una-direccion-larguisima-que-no-tiene-ningun-espacio-en-medio-para-partirla';
  const cases: [string, string, any][] = [['palabra', url, {}], ['japones', 'これは日本語の字幕です。とても長いので改行が必要ですが空白がありません。', { size: .08 }], ['alto', Array.from({ length: 14 }, (_, i) => 'Línea ' + (i + 1)).join('\n'), {}], ['altoescala', Array.from({ length: 14 }, (_, i) => 'Línea ' + (i + 1)).join('\n'), {}], ['derecha', 'Uno\nDos dos dos', { align: 'right', box: '#ff0000' }]];
  for (const [name, content, st] of cases) {
    const c: any = text('t', 0, 5, content, st); if (name === 'altoescala') c.transform.scale = .4;
    await seed(page, doc([], [track('T1', 'text', 'T1', [c])]), {}); await page.waitForTimeout(700);
    await monitor(page).screenshot({ path: SP + `/shots/c11-${name}.png` });
  }
});
test('C12 fotos reproduciendo', async ({ page }) => {
  page.on('console', (m) => m.type() === 'error' && console.log('CONSOLE', m.text().slice(0, 300)));
  const ids = ['f0', 'f1', 'f2', 'f3'];
  await seed(page, doc([...ids.map((id) => image(id, 4032, 3024)), video('long', 60, false)], [track('L', 'video', 'V1', [media('l', 'long', 0, 60)]), ...ids.map((id, i) => track('V' + i, 'video', 'V' + (i + 2), [media('c' + i, id, 1, 20, { transform: { x: -.3 + i * .2, y: .3, scale: .15, rotation: 0, opacity: 1 } })]))]),
    { ...L, ...Object.fromEntries(ids.map((id) => [id, M + 'photo.jpg'])) });
  await page.waitForTimeout(1000); await control(page, 'Reproducir').click();
  const h = () => monitor(page).locator('canvas').evaluate((c: HTMLCanvasElement) => { const x = new OffscreenCanvas(c.width, c.height).getContext('2d')!; x.drawImage(c, 0, 0); return x.getImageData(0, 0, c.width, 100).data.reduce((a, b) => (a * 31 + b) | 0, 0); });
  for (let i = 0; i < 6; i++) { await page.waitForTimeout(1000); const s = new Set<number>(); for (let j = 0; j < 8; j++) { s.add(await h()); await page.waitForTimeout(60); } console.log('C12', await timecode(page).textContent(), 'imagenes distintas en 0,5 s:', s.size, (await monitor(page).textContent())?.includes('Cargando')); }
});
