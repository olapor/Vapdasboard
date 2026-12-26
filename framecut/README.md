# FRAMECUT

Editor de vídeo en el navegador, en español e inglés. Se usa en ordenador, tablet y teléfono, se puede instalar y
funciona sin conexión. Todo ocurre en el propio dispositivo: los vídeos no salen de él y no hay costes de servidor.

**Qué hace hoy**

- **Empezar** en blanco, con un ejemplo o con una de las cinco plantillas ya montadas, en las que solo hay que poner los
  vídeos en los huecos.
- **Biblioteca por categorías**, con miniaturas que se aplican de un toque: medios, audio, texto, elementos, efectos,
  transiciones, filtros y subtítulos. Incluye 5 músicas, 13 efectos de sonido, 19 formas y 32 pegatinas, todo propio.
- **Montar**: varias pistas, cortar, recortar, mover con imán, copiar y pegar, duplicar, cerrar huecos, congelar un
  fotograma, reemplazar un archivo, marcadores, adaptar el montaje a otro formato, velocidad sin cambiar el tono, menú contextual y atajos de teclado.
- **Imagen**: mover, escalar y girar sobre el propio monitor, recorte y volteo, fusión, croma, filtros, curvas y color,
  efectos, transiciones animación de entrada y salida, zoom
  lento y keyframes.
- **Texto**: catorce tipos de letra, contorno, sombra, animaciones y plantillas de título. Subtítulos con importación y
  exportación SRT y VTT.
- **Sonido**: volumen, fundidos, quitar silencios, normalizar, bajar la música con la voz y separar el audio.
- **Grabar** voz, cámara o pantalla.
- **Exportar** a MP4 (H.264 y AAC), y copias de seguridad para llevar un proyecto a otro equipo.

Solo se ha probado en Chromium. La velocidad al exportar depende del dispositivo.

**Cuentas y suscripciones** están construidas, pero apagadas hasta que se pongan las claves de Supabase y Stripe:
[puesta en marcha](./docs/puesta-en-marcha-nube.md). Sin ellas, la aplicación funciona entera en local. El servicio que
exporta en el servidor está en [apps/render](./apps/render/README.md); funciona en local y no está conectado a la
aplicación.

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
