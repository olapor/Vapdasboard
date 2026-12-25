import { readFileSync } from 'node:fs';
import type { Page } from '@playwright/test';
export const S = 705600000;
export const SP = '/tmp/claude-0/s/001753190353/scratchpad';
export const media = (id: string, assetId: string, start: number, duration: number, extra: any = {}) => ({
  kind: 'media', id, assetId, start: Math.round(start * S), duration: Math.round(duration * S), sourceIn: 0, sourceOut: Math.round(duration * S), speed: 1,
  transform: { x: 0, y: 0, scale: 1, rotation: 0, opacity: 1 }, color: { exposure: 0, contrast: 0, saturation: 0, temperature: 0, tint: 0 }, effects: [], keyframes: {}, audio: { volume: 1, fadeIn: 0, fadeOut: 0 }, ...extra });
export const text = (id: string, start: number, duration: number, content: string, extra: any = {}) => ({
  kind: 'text', id, start: Math.round(start * S), duration: Math.round(duration * S),
  transform: { x: 0, y: 0, scale: 1, rotation: 0, opacity: 1 }, color: { exposure: 0, contrast: 0, saturation: 0, temperature: 0, tint: 0 }, effects: [], keyframes: {},
  text: { content, font: 'archivo', weight: 700, size: 0.12, color: '#ffffff', align: 'center', box: null, ...extra } });
export const track = (id: string, kind: string, name: string, clips: any[], transitions: any[] = []) => ({ id, kind, name, muted: false, hidden: false, locked: false, clips, transitions });
export const video = (id: string, sec: number, audio = true, name = id + '.mp4') => ({ id, name, bytes: 1, kind: 'video', duration: Math.round(sec * S), width: 320, height: 180, averageFrameRate: 25, videoCodec: 'H.264', audio: audio ? { codec: 'AAC', channels: 2, sampleRate: 48000 } : null });
export const audioA = (id: string, sec: number, name = id + '.mp3') => ({ id, name, bytes: 1, kind: 'audio', duration: Math.round(sec * S), audio: { codec: 'AAC', channels: 2, sampleRate: 48000 } });
export const image = (id: string, w: number, h: number, name = id + '.jpg') => ({ id, name, bytes: 1, kind: 'image', width: w, height: h });
export const doc = (assets: any[], tracks: any[], settings: any = {}, name = 'Auditoría') => ({
  schemaVersion: 2, id: 'aud', name, createdAt: new Date().toISOString(),
  settings: { width: 1920, height: 1080, frameRate: { num: 25, den: 1 }, sampleRate: 48000, background: '#000000', ...settings },
  assets: Object.fromEntries(assets.map((a) => [a.id, a])), tracks });
/** files: assetId -> ruta */
export async function seed(page: Page, document: any, files: Record<string, string>, open = true) {
  await page.goto('/');
  await page.getByRole('button', { name: /Nuevo proyecto|New project/ }).first().waitFor();
  const byPath = new Map<string, string>();
  for (const path of Object.values(files)) if (!byPath.has(path)) byPath.set(path, readFileSync(path).toString('base64'));
  for (const [path, b64] of byPath) await page.evaluate(([p, b]) => { ((window as any).__f ??= {})[p!] = b; }, [path, b64]);
  await page.evaluate(async ([document, files]) => {
    const db = await new Promise<IDBDatabase>((res, rej) => { const r = indexedDB.open('framecut'); r.onsuccess = () => res(r.result); r.onerror = () => rej(r.error); });
    const cache = new Map<string, Blob>();
    for (const [id, path] of Object.entries(files)) {
      let blob = cache.get(path);
      if (!blob) { blob = await (await fetch('data:application/octet-stream;base64,' + (window as any).__f[path])).blob(); cache.set(path, blob); }
      await new Promise<void>((res, rej) => { const tx = db.transaction('media', 'readwrite'); tx.objectStore('media').put({ id, file: blob, thumbnail: null, peaks: null }); tx.oncomplete = () => res(); tx.onerror = () => rej(tx.error); });
    }
    const s = document.settings;
    await new Promise<void>((res, rej) => { const tx = db.transaction(['documents', 'projects'], 'readwrite');
      tx.objectStore('documents').put({ id: document.id, revision: 1, document });
      tx.objectStore('projects').put({ id: document.id, name: document.name, updatedAt: new Date().toISOString(), ...s });
      tx.oncomplete = () => res(); tx.onerror = () => rej(tx.error); });
    db.close();
  }, [document, files] as const);
  if (open) { await page.goto('/editor/aud'); await page.getByLabel(/Nombre del proyecto|Project name/).waitFor(); }
}
export const stored = (page: Page, id = 'aud') => page.evaluate(async (id) => {
  const db = await new Promise<IDBDatabase>((res, rej) => { const r = indexedDB.open('framecut'); r.onsuccess = () => res(r.result); r.onerror = () => rej(r.error); });
  const v = await new Promise<any>((res) => { const r = db.transaction('documents').objectStore('documents').get(id); r.onsuccess = () => res(r.result); }); db.close(); return v; }, id);
