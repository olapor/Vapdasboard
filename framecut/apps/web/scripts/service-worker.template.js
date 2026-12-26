// Guarda la aplicación en el dispositivo. Los proyectos y vídeos no pasan por aquí: están en IndexedDB.
// Solo se guardan los archivos de la versión y las dos páginas de abajo, que el servidor compone sin mirar
// quién ha entrado. Las pantallas de cuenta y las respuestas de `/api` nunca se guardan.
const VERSION = '__VERSION__';
const ASSETS = '__ASSETS__';
const PREFIX = 'framecut-app-';
const CACHE = PREFIX + VERSION;
const HOME = '/';
const EDITOR = '/editor/sin-conexion';

const savePages = async () => {
  const cache = await caches.open(CACHE);
  await cache.addAll([HOME, EDITOR].map((url) => new Request(url, { cache: 'reload' })));
};

self.addEventListener('install', (event) => {
  // Todo o nada: con una versión a medias, la aplicación no arrancaría sin conexión.
  event.waitUntil(
    Promise.all([caches.open(CACHE).then((cache) => cache.addAll(ASSETS)), savePages()]).then(() =>
      self.skipWaiting(),
    ),
  );
});

self.addEventListener('activate', (event) => {
  event.waitUntil(
    (async () => {
      const keys = (await caches.keys()).filter((key) => key.startsWith(PREFIX) && key !== CACHE);
      // Se conserva la anterior: una pestaña que siga abierta con ella aún puede necesitar archivos suyos.
      await Promise.all(keys.slice(0, -1).map((key) => caches.delete(key)));
      await self.clients.claim();
    })(),
  );
});

self.addEventListener('message', (event) => {
  if (event.data === 'paginas') event.waitUntil(savePages().catch(() => undefined));
});

self.addEventListener('fetch', (event) => {
  const { request } = event;
  const url = new URL(request.url);
  if (request.method !== 'GET' || url.origin !== self.location.origin) return;
  if (request.mode === 'navigate') {
    event.respondWith(page(request, url));
  } else if (url.pathname.startsWith('/_next/static/')) {
    // Su nombre cambia con su contenido: lo guardado nunca queda anticuado.
    event.respondWith(asset(request));
  }
});

/**
 * Se entrega una respuesta nueva, sin dirección propia. La guardada haría que un Worker perdiera lo que
 * lleva tras `#`, que es donde Turbopack le pasa su configuración, y no arrancaría.
 */
async function asset(request) {
  const saved = await caches.match(request);
  if (!saved) return fetch(request);
  return new Response(saved.body, { status: saved.status, headers: saved.headers });
}

/** Primero la red, para tener siempre la última versión. */
async function page(request, url) {
  try {
    return await fetch(request);
  } catch (error) {
    const saved = await caches.open(CACHE);
    // Las demás páginas necesitan conexión: se vuelve a los proyectos, que no.
    if (url.pathname !== HOME && !url.pathname.startsWith('/editor/'))
      return Response.redirect(HOME);
    const shell = url.pathname === HOME ? HOME : EDITOR;
    // `ignoreVary`: la respuesta depende de cabeceras internas de Next que aquí no importan.
    const response = await saved.match(shell, { ignoreVary: true });
    if (!response) throw error;
    return response;
  }
}
