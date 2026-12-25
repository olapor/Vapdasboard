import { test } from '@playwright/test';
import { audioA, doc, image, media, S, seed, SP, stored, text, track, video } from './aud-lib';
import { createProject, fixture, importFiles } from './helpers';
import { pixel, seek, control, monitor, timecode } from './monitor-helpers';
const M = SP + '/m/';
const L = { long: M + 'long.mp4' };
test('B1 editar y recargar enseguida', async ({ page }) => {
  let lost = 0; const res: string[] = [];
  for (const delay of [0, 0, 0, 100, 300, 500]) {
    await seed(page, doc([video('long', 60, false)], [track('V1', 'video', 'V1', [media('m', 'long', 0, 60)])]), L);
    await page.waitForTimeout(500);
    const n = page.getByLabel('Nombre del proyecto');
    const name = 'N' + Math.random();
    await n.fill(name); await n.press('Enter');
    if (delay) await page.waitForTimeout(delay);
    await page.reload(); await n.waitFor();
    const ok = (await n.inputValue()) === name; if (!ok) lost++; res.push(`${delay}ms:${ok ? 'ok' : 'PERDIDO'}`);
  }
  console.log('B1', res.join(' '), 'perdidos', lost);
  for (const delay of [0, 200]) {
    const p = await page.context().newPage();
    await seed(p, doc([], [track('V1', 'video', 'V1', [])]), {});
    await p.waitForTimeout(500);
    await p.getByLabel('Nombre del proyecto').fill('cerrada'); await p.getByLabel('Nombre del proyecto').press('Enter');
    if (delay) await p.waitForTimeout(delay);
    await p.close(); await page.waitForTimeout(500); console.log('B1 cerrar pestaña', delay, (await stored(page)).document.name);
  }
});
test('B2 recargar durante importacion', async ({ page }) => {
  await createProject(page, 'x');
  const dialogs: string[] = []; page.on('dialog', async (d) => { dialogs.push(d.type()); await d.accept(); });
  await page.locator('input[type=file]').setInputFiles([M + 'music.mp3', M + 'long.mp4', M + 'photo.jpg']);
  await page.waitForTimeout(150);
  console.log('importando', await page.locator('progress').count());
  await page.reload(); await page.waitForTimeout(1500);
  console.log('B2 dialogs', dialogs, 'medios', await page.getByRole('list', { name: 'Archivos del proyecto' }).count(), await page.locator('progress').count(), await page.evaluate(async () => { const db: any = await new Promise((r) => { const q = indexedDB.open('framecut'); q.onsuccess = () => r(q.result); }); return new Promise((r) => { const q = db.transaction('media').objectStore('media').count(); q.onsuccess = () => r(q.result); }); }));
});
test('B3 cuota llena y salir a proyectos', async ({ page }) => {
  await seed(page, doc([], [track('V1', 'video', 'V1', [])]), {});
  const dialogs: string[] = []; page.on('dialog', async (d) => { dialogs.push(d.type()); await d.accept(); });
  await page.evaluate(() => { const put = IDBObjectStore.prototype.put; IDBObjectStore.prototype.put = function (...a: any) { if (this.name === 'documents') throw new DOMException('x', 'QuotaExceededError'); return (put as any).apply(this, a); }; });
  await page.getByLabel('Nombre del proyecto').fill('Nuevo nombre'); await page.getByLabel('Nombre del proyecto').press('Enter');
  await page.waitForTimeout(1000);
  console.log('B3', await page.getByRole('alert').allTextContents());
  await page.getByRole('link', { name: 'Volver a Proyectos' }).click(); await page.waitForTimeout(1000);
  console.log('B3 url', page.url(), dialogs, (await stored(page)).document.name, await page.getByRole('alert').allTextContents());
});
test('B4 dos pestañas', async ({ page, context }) => {
  await seed(page, doc([], [track('V1', 'video', 'V1', [])]), {});
  const b = await context.newPage(); await b.goto('/editor/aud'); await b.getByLabel('Nombre del proyecto').waitFor();
  console.log('B4 aviso al abrir segunda', await b.getByRole('alert').allTextContents(), await page.getByRole('alert').allTextContents());
  await page.getByLabel('Nombre del proyecto').fill('uno'); await page.getByLabel('Nombre del proyecto').press('Enter'); await page.waitForTimeout(900);
  console.log('B4 aviso en la segunda tras guardar la primera', await b.getByRole('alert').allTextContents());
  await b.getByLabel('Nombre del proyecto').fill('dos'); await b.getByLabel('Nombre del proyecto').press('Enter'); await b.waitForTimeout(900);
  console.log('B4 conflicto', await b.getByRole('alert').allTextContents(), await b.getByRole('alert').getByRole('button').allTextContents());
});
test('B5 fps y documento invalido', async ({ page }) => {
  await seed(page, doc([video('long', 60, false)], [track('V1', 'video', 'V1', [media('m', 'long', 0, 1 / 30, { sourceOut: S / 30 })])], { frameRate: { num: 30, den: 1 } }), L);
  for (const f of ['24/1', '60/1']) { await page.getByLabel('Fotogramas por segundo').selectOption(f); await page.waitForTimeout(100); }
  await seek(page, '2'); 
  await page.getByRole('button', { name: 'Dividir en el cabezal' }).click(); await page.waitForTimeout(1200);
  console.log('B5 clips', await page.locator('[data-clip-id]').count(), await page.getByRole('status').first().textContent());
  await page.reload(); await page.waitForTimeout(1500);
  console.log('B5 tras recargar:', (await page.locator('main').textContent())?.slice(0, 200));
});
test('B6 atajos tras tocar un deslizador', async ({ page }) => {
  await seed(page, doc([video('long', 60, false)], [track('V1', 'video', 'V1', [media('m', 'long', 0, 60)])]), L);
  await page.locator('[data-clip-id] button').first().click();
  const sl = page.getByRole('slider', { name: /Escala/ }); await sl.scrollIntoViewIfNeeded();
  const b = (await sl.boundingBox())!; await page.mouse.click(b.x + b.width * .4, b.y + b.height / 2);
  await page.keyboard.press('Space'); await page.waitForTimeout(500);
  console.log('B6 espacio reproduce?', await control(page, 'Pausar').count());
  await page.keyboard.press('Control+k'); await page.waitForTimeout(100);
  const prevented = await page.evaluate(() => new Promise((r) => { window.addEventListener('keydown', (e) => r(e.defaultPrevented), { once: true }); document.activeElement!.dispatchEvent(new KeyboardEvent('keydown', { key: 'k', code: 'KeyK', ctrlKey: true, bubbles: true, cancelable: true })); }));
  console.log('B6 clips tras Ctrl+K', await page.locator('[data-clip-id]').count(), 'prevented', prevented, 'foco', await page.evaluate(() => document.activeElement?.outerHTML.slice(0, 80)));
  await page.keyboard.press('Delete'); console.log('B6 clips tras Supr', await page.locator('[data-clip-id]').count());
});
test('B7 arrastre de archivos cancelado', async ({ page }) => {
  await createProject(page, 'x'); 
  const cdp = await page.context().newCDPSession(page);
  const data = { items: [], files: [fixture('naranja.png')], dragOperationsMask: 1 };
  const ev = (type: any, x: number, y: number) => cdp.send('Input.dispatchDragEvent', { type, x, y, data });
  const hint = () => page.getByText('Suelta los archivos para importarlos').count();
  await ev('dragEnter', 140, 200); await ev('dragOver', 140, 200); await page.waitForTimeout(200); console.log('B7 dentro', await hint());
  for (const [x, y] of [[140, 300], [600, 300], [140, 250], [900, 200]] as const) { await ev('dragOver', x, y); await page.waitForTimeout(80); }
  await ev('dragCancel', 0, 0); await page.waitForTimeout(400); console.log('B7 tras salir', await hint());
});
test('B8 soltar medio sin pista compatible', async ({ page }) => {
  await seed(page, doc([video('long', 60, false)], [track('A1', 'audio', 'A1', [])]), L);
  await page.locator('li [draggable=true]').first().dragTo(page.locator('[data-track-id]').first()); await page.waitForTimeout(300);
  console.log('B8 clips', await page.locator('[data-clip-id]').count(), await page.getByRole('alert').allTextContents());
});
