# FRAMECUT

Editor de vídeo en el navegador, en español e inglés. Se usa en ordenador, tablet y teléfono, se puede instalar y
funciona sin conexión. Todo ocurre en el propio dispositivo: los vídeos no salen de él y no hay costes de servidor.

**Qué hace hoy**

- **Empezar** en blanco, con un ejemplo o con una de las cinco plantillas ya montadas, en las que solo hay que poner los
  vídeos en los huecos.
- **Biblioteca por categorías**, con miniaturas que se aplican de un toque: medios, audio, texto, elementos, efectos,
  transiciones, filtros y subtítulos. Incluye 5 músicas, 13 efectos de sonido, 19 formas y 32 pegatinas, todo propio.
- **Montar**: varias pistas, cortar, recortar, mover con imán, copiar y pegar, duplicar, cerrar huecos, congelar un
  fotograma, reemplazar un archivo, marcadores, adaptar el montaje a otro formato, velocidad fija o con curva sin cambiar el tono, menú
  contextual y atajos de teclado.
- **Imagen**: mover, escalar y girar sobre el propio monitor, recorte y volteo, fusión, croma, filtros, LUT `.cube`, curvas y color,
  efectos, transiciones, animación de entrada y salida, zoom lento y keyframes.
- **Texto**: catorce tipos de letra, contorno, sombra, animaciones y plantillas de título. Subtítulos con importación SRT
  y VTT, exportación SRT, 32 estilos y palabra resaltada; también automáticos, sin que el sonido salga del dispositivo.
- **Sonido**: volumen, fundidos, quitar silencios, normalizar, bajar la música con la voz y separar el audio.
- **Grabar** voz, cámara o pantalla.
- **Exportar** a MP4 (H.264 y AAC) o a GIF animado de hasta 30 segundos, con el chip de vídeo del equipo si lo hay, y copias de seguridad para llevar un proyecto a otro equipo.

Solo se ha probado en Chromium. La velocidad al exportar depende del dispositivo.

**Automatizar** (`/automatizar`, `/directos`, `/canal` y `/comunidad`)

- **Crear:** uno o varios vídeos y una receta; salen montados y exportados solos, en el dispositivo.
  De un vídeo largo propone los mejores momentos con su nota y el porqué, y se ven y se eligen antes de crearlos.
  Se pueden buscar por tema, con unos segundos de contexto, un titular para cada uno y hasta cinco versiones por clip.
- **Reencuadre:** al pasar a vertical busca las caras y sigue a quien habla, pone a dos personas una encima de otra, o la
  cámara de quien juega arriba y el juego abajo. Todo en el dispositivo, con [YuNet](./apps/web/public/modelos/LICENCIA.txt).
- **Directos:** escucha el chat público de hasta cuatro canales de Twitch, sin claves, y apunta cuándo se dispara y por qué.
  No descarga ni recorta el directo: da la hora, o el minuto de la grabación.
- **Publicar:** sube cada vídeo a YouTube y TikTok al terminar, o lo programa en YouTube. Apagado hasta poner las claves
  ([guía](./docs/publicar-en-redes.md)). Probado solo contra un sustituto local, no contra las redes de verdad.
- **Mi canal:** cifras, cambios y comentarios de YouTube.
- **Comunidad:** votar títulos y miniaturas, y compartir recetas. Necesita las cuentas y la migración de diciembre.

**Las cuentas** ya funcionan en la web publicada. Con ellas encendidas, toda la aplicación pide entrar; sin conexión se
puede seguir trabajando. Para entrar con Face ID o la huella, activa Passkeys en Supabase (Authentication → Passkeys) con el dominio de la web
como «Relying Party ID»: el botón aparece solo. Si algún día cambias de dominio, cada persona tendrá que activarlo otra vez. Los proyectos en la nube, las suscripciones y las
funciones con IA de Claude están hechos y apagados: se encienden al poner sus claves ([puesta en marcha](./docs/puesta-en-marcha-nube.md)).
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
