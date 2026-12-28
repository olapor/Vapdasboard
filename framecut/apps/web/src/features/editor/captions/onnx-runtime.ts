import { SPEECH_CACHE } from './speech-model';

/** El motor de los modelos. Se sirve desde la propia aplicación y se guarda para trabajar sin conexión. */
export const RUNTIME = new URL('onnxruntime-web/ort-wasm-simd-threaded.wasm', import.meta.url);

/** Una descarga que se queda guardada en el dispositivo. */
export async function loadOnce(
  url: string | URL,
  download: (url: string | URL) => Promise<Response> = fetch,
): Promise<ArrayBuffer> {
  const cache = await caches.open(SPEECH_CACHE);
  const saved = await cache.match(url);
  if (saved) return saved.arrayBuffer();
  const response = await download(url);
  if (!response.ok) throw new Error(`${response.status} ${response.statusText}`);
  await cache.put(url, response.clone());
  return response.arrayBuffer();
}
