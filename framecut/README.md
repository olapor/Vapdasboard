# FRAMECUT

Editor de vídeo en el navegador, en español e inglés. **Terminadas las fases 1 a 5 de 10, y la
exportación desde el navegador.**

Hoy se pueden importar vídeo, audio e imágenes; montarlos en varias pistas; añadir títulos, transiciones, color,
efectos, fundidos y animaciones; reproducir el resultado con sonido, y exportarlo a MP4 (H.264 y AAC). Todo se deshace y
se guarda solo. El vídeo se crea en el propio dispositivo, con la pestaña abierta, y su velocidad depende de él. Los
proyectos se guardan únicamente en el navegador donde se crean; con «Guardar copia» y «Abrir copia» pasan a otro
dispositivo. Se puede instalar y usar sin conexión. Solo se ha probado en Chromium.

Las cuentas, los proyectos en la nube y las suscripciones están hechos y apagados: se encienden al poner las claves
([puesta en marcha](./docs/puesta-en-marcha-nube.md)). Sin ellas no aparece nada de eso, y editar nunca pide cuenta.
El servicio que exporta en el servidor está en [apps/render](./apps/render/README.md). Funciona en local; todavía no está
conectado a la aplicación.

La arquitectura, las fases y las decisiones pendientes están en [ARCHITECTURE.md](./ARCHITECTURE.md).

## Desarrollo

Requiere Node 22 y pnpm 10.

```bash
pnpm install
pnpm dev        # http://localhost:3000
pnpm verify     # formato, tipos, lint, unitarias, compilación y extremo a extremo
```

Las pruebas de extremo a extremo necesitan Chromium: `pnpm --filter @framecut/web exec playwright install chromium`.
Se ejecutan contra la compilación de producción, así que `pnpm e2e` por separado requiere un `pnpm build` previo. Las de
exportación comprueban los archivos con FFmpeg: hacen falta `ffmpeg` y `ffprobe` en el sistema.

`pnpm e2e:nube` prueba las cuentas contra servicios locales. Necesita PostgreSQL 16 instalado y, la primera vez, red para
descargar GoTrue y PostgREST. `pnpm --filter @framecut/web capturas` rehace las capturas de `/inicio`.
