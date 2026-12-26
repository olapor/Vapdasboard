# FRAMECUT

Editor de vídeo en el navegador, en español e inglés. Se usa en ordenador, tablet y teléfono, se puede instalar y
funciona sin conexión. Todo ocurre en el propio dispositivo: los vídeos no salen de él y no hay costes de servidor.

**Qué hace hoy**

- **Montar**: varias pistas, cortar, recortar, mover con imán, copiar y pegar, duplicar, cerrar huecos, congelar un
  fotograma, velocidad sin cambiar el tono, menú contextual y atajos de teclado.
- **Imagen**: mover, escalar y girar sobre el propio monitor, recorte y volteo, fusión, croma, filtros, curvas y color,
  efectos, transiciones y animación con keyframes.
- **Texto**: catorce tipos de letra, contorno, sombra, animaciones y plantillas de título. Subtítulos con importación SRT y
  VTT, exportación SRT, plantillas y palabra resaltada; también automáticos, sin que el sonido salga del dispositivo.
- **Sonido**: volumen, fundidos, quitar silencios, normalizar, bajar la música con la voz y separar el audio.
- **Grabar** voz, cámara o pantalla.
- **Exportar** a MP4 (H.264 y AAC), y copias de seguridad para llevar un proyecto a otro equipo.

Solo se ha probado en Chromium. La velocidad al exportar depende del dispositivo.

**Las cuentas**, los proyectos en la nube y las suscripciones están hechos y apagados: se encienden al poner las claves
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
