# Auditoría de las fases 1 a 5 y de la exportación local

> **Estado (26-12-2026):** corregidos los fallos 1 a 11, con pruebas en `e2e/auditoria.spec.ts` y las unitarias, salvo
> el 10 (volumen con muchas pistas), corregido sin prueba propia. Siguen abiertos los fallos bajos y las carencias.

Revisión independiente sobre el commit `6b61275`. No se ha cambiado código de producto. Quedan fuera `apps/render` y
`supabase/`.

**Conclusión.** La base cumple casi todo lo pedido, pero hay cinco fallos que pueden perder trabajo o impedir exportar.
Conviene corregirlos antes de añadir funciones. Los dos más urgentes (1 y 2) aparecen en montajes normales.

## 1. Fallos confirmados

Todos se han reproducido en Chromium con la compilación de producción, salvo donde se indica. «Prueba» señala la que queda
en la suite marcada como fallo esperado: al corregirlo, avisa.

### Críticos

**1. Con más de 24 archivos, un clip largo deja de leerse y la exportación falla.**
`packages/engine/src/frames/media-library.ts:37-41`.
La caché cierra el archivo abierto hace más tiempo aunque se siga leyendo: solo cuenta como uso abrirlo.

- Música de fondo y 30 clips de medio segundo: el sonido se corta a los 11 s y no vuelve.
- Vídeo de fondo y 30 clips encima: el fondo pasa a negro a los 12 s, con «No se puede leer…».
- Exportar ese montaje se detiene y culpa al archivo: «está dañado o este navegador no lo admite». No lo está.
- _Arreglo:_ contar referencias y no cerrar archivos con lecturas abiertas; el límite, solo para los que nadie usa.
- _Prueba:_ `apps/web/e2e/auditoria.spec.ts`, «más de 24 archivos».

**2. Con cuatro fotos de móvil a la vez, una desaparece, también en el vídeo exportado y sin avisar.**
`packages/engine/src/frames/still-images.ts:6,10,19`.
Caben 48 Mpx y cada foto de 4032×3024 ocupa 12,2. Al guardar la cuarta se cierra la primera, que aún se iba a dibujar.

- Parado y exportado: una foto sale negra. La exportación dice «Vídeo listo».
- Reproduciendo, con un vídeo debajo: la imagen se queda congelada en «Cargando…», porque se expulsan unas a otras.
- _Arreglo:_ no liberar las imágenes que usa el fotograma en curso, y reducirlas al tamaño que se necesita.
- _Prueba:_ `auditoria.spec.ts`, «cuatro fotos de teléfono».

**3. Un proyecto puede quedar guardado de forma que ya no se abre.**
`packages/core/src/timeline/track.ts:111-121`, `timeline/timing.ts:85-91` y `apps/web/src/data/indexeddb-repository.ts:47`.
Cambiar los fps alarga clips sin tocar su tramo de origen. Si después se divide, se recorta por el inicio o se pisa el
final sobrante, ese tramo queda vacío o negativo. Se guarda sin validar y al reabrir dice «Sus datos están dañados».

- Pasos: clip de un fotograma a 30 fps → 24 → 60 → dividir en el fotograma 2 → recargar.
- Una prueba aleatoria de 1500 sesiones lo provocó con dividir, recortar y mover. No encontró otros documentos inválidos
  ni fallos al deshacer. Necesita dos cambios de fps y editar los últimos fotogramas: es poco frecuente, pero se pierde todo.
- _Arreglo:_ ajustar `sourceIn`/`sourceOut` al cambiar los fps; validar antes de guardar; reparar al abrir los ya dañados.
- _Prueba:_ `packages/core/src/timeline/fps-dos-veces.test.ts`.

### Altos

**4. Recargar o cambiar de dirección justo después de editar pierde el cambio.**
`apps/web/src/features/editor/session/autosaver.ts:24` y `editor-session.ts` (`onVisibilityChange`, `onBeforeUnload`).
Se perdió en 9 de 9 intentos con esperas de 0 a 500 ms; con 900 ms se guardó. El guardado al ocultar la página empieza, pero
la página se descarta antes de que termine. Cerrar la pestaña con cierre normal sí guardó en el único intento.
`ARCHITECTURE.md` §10 lo da por resuelto.

- Tampoco se avisa al recargar durante una importación: con tres archivos en curso no hubo pregunta y no quedó ninguno.
- _Arreglo:_ preguntar en `beforeunload` si el estado no es «Guardado» o si se está importando.
- _Prueba:_ `auditoria.spec.ts`, «recargar justo después de editar».

**5. Volver a Proyectos con el guardado fallido descarta los cambios sin preguntar.**
`apps/web/src/features/editor/editor-header.tsx`, `BackLink`.
Solo pregunta si hay una exportación en riesgo. Con el almacenamiento lleno se ve el aviso rojo, se pulsa el logotipo y lo
editado se pierde.

- _Arreglo:_ incluir `saveStatus` y las importaciones en esa misma pregunta.
- _Prueba:_ `auditoria.spec.ts`, «volver a Proyectos».

**6. Con dos pestañas, la que llega tarde solo puede tirar su trabajo.** `save-problem.tsx:16-22`.
No se avisa al abrir el mismo proyecto por segunda vez, ni cuando la otra guarda. El conflicto aparece al editar y la única
salida es «Cargar la versión guardada». Basta con cambiar el nombre desde Proyectos para provocarlo.

- _Arreglo:_ avisar al abrir y ofrecer «Guardar como copia».

### Medios

**7. Los textos se cortan en vez de ajustarse.** `packages/engine/src/render/text-layout.ts:19-39` y `text-image.ts:13`.

- Una dirección web larga o una frase en japonés, sin espacios, se sale por los dos lados.
- Con 14 líneas al tamaño por defecto solo se ven 7 enteras. Reducir la escala no recupera las demás: el texto se dibuja en
  un lienzo del tamaño del fotograma. Tampoco se pueden hacer créditos que suban.
- _Prueba:_ `packages/engine/src/render/palabra-larga.test.ts`, para la palabra larga.

**8. Tras mover un deslizador, los atajos dejan de funcionar.** `apps/web/src/features/editor/use-shortcuts.ts:24,66`.
Espacio no reproduce y Supr no elimina. Ctrl+K no divide y queda para el navegador. Es el gesto más repetido: ajustar y
reproducir.

- _Arreglo:_ en deslizadores, casillas y colores, reservar solo las teclas que usan.
- _Prueba:_ `auditoria.spec.ts`, «el espacio reproduce».

**9. «Suelta los archivos para importarlos» puede quedarse fijo.** `media/use-file-drop.ts:14-22`.
Si el arrastre entra por un botón de Medios, ese botón desaparece y su `dragleave` no llega. Se registraron 3 entradas y 1
salida, así que el contador no vuelve a cero y la biblioteca queda tapada hasta soltar otro archivo. Demostrado con el
registro de eventos; la salida de la ventana no se pudo simular.

**10. Cambiar el volumen con muchas pistas sonando puede dejar el proyecto mudo.** `preview/audio-output.ts:74-83`.
Cada movimiento vuelve a pedir un segundo de mezcla y lo pedido antes no se cancela. Con 9 pistas, el sonido se cortó durante
el arrastre y seguía mudo más de 2 s después de soltar. Con 1 y 3 pistas no pasó. La máquina estaba cargada: el umbral
depende del equipo.

**11. En el móvil, la timeline vuelve al principio al pasar por otra pestaña.** `layouts.tsx`, `PanelTabs`.
Desplazamiento de 900 px → Inspector → Timeline: queda en 0. En tablet y escritorio no pasa.

### Bajos

**12.** Soltar un medio cuando no hay pista compatible no hace nada ni lo explica; el botón «+» sí crea la pista
(`timeline/use-asset-drop.ts:53-57`).
**13.** Los GIF animados entran como imagen fija, sin avisar (`engine/src/image-type.ts:8`).
**14.** Con una foto HEIC, el mensaje aconseja «Conviértelo a H.264», que es para vídeo (`i18n/es.ts`, `unsupported-codec`; igual
en inglés). Visto en el código.
**15.** A 29,97 fps, escribir `1:00:00` lleva a `00:00:59;28`: ese código no existe y debería ir al siguiente válido
(`core/src/timeline/timecode.ts:38-48`). Visto en el código.

## 2. Sospechas sin confirmar

- **Monitor bloqueado.** Un error inesperado al dibujar deja `busy` activado para siempre
  (`preview/render.worker.ts`, `work`). No se ha encontrado cómo provocarlo.
- **Sonido mudo hasta recargar.** Una mezcla rechazada rompe la cola entera (`preview/audio.worker.ts:19-31`). Tampoco se ha
  provocado.
- **Desalojo por el navegador.** En `6b61275` no se pedía permiso para conservar los datos. La rama principal ya lo pide al
  importar; un proyecto solo con textos sigue sin esa protección.

## 3. Requisitos

| Requisito                               | Estado  | Evidencia                                                                                    |
| --------------------------------------- | ------- | -------------------------------------------------------------------------------------------- |
| Diseño oscuro y propio                  | Cumple  | Capturas a 1440×900, tablet y Pixel 7                                                        |
| Escritorio, tablet y móvil              | Cumple  | Cambio entre cuatro tamaños reproduciendo, sin parar ni desbordar. Fallo 11                  |
| Sin botones decorativos ni datos falsos | Cumple  | Revisión del código de la interfaz                                                           |
| Accesibilidad y teclado                 | Parcial | Sin teclado para recortar el inicio, cambiar de pista ni elegir dónde colocar un medio; fallo 8 |
| Español e inglés                        | Parcial | Completos y tipados, pero el idioma solo se cambia en Proyectos                              |
| Importar vídeo, imagen y audio          | Cumple  | `media.spec.ts` existente (no reejecutada) e importación propia de MP4, GIF y SVG            |
| Biblioteca, miniaturas y metadatos      | Cumple  | `asset-tile.tsx`, `asset-inspector.tsx`                                                      |
| Validación, códecs y límites            | Cumple  | `analyze.ts`, `limits.ts`; un SVG con código se rechaza                                      |
| Timeline multipista y edición           | Cumple  | Prueba aleatoria de comandos. Excepción: fallo 3                                             |
| Previsualización en tiempo real         | Parcial | Fallos 1 y 2                                                                                 |
| Audio: ondas, volumen y fundidos        | Parcial | Fallos 1 y 10. La velocidad cambia el tono (documentado)                                     |
| Texto y títulos                         | Parcial | Fallo 7; tres tipos de letra; sin borde ni sombra                                            |
| Subtítulos                              | Parcial | Uno a uno, sin importar ni exportar SRT                                                      |
| Transiciones, efectos, color, keyframes | Cumple  | Revisión del código y pruebas existentes; 4 transiciones, 4 efectos y 5 ajustes de color     |
| Deshacer y rehacer                      | Cumple  | La prueba aleatoria comprobó deshacer tras cada comando                                      |
| Autoguardado                            | Parcial | Fallos 3 a 6                                                                                 |
| Modelo tipado y piezas separadas        | Cumple  | `core`, `engine` y `web`, con dependencias en un solo sentido                                |
| Mover un clip no re-renderiza todo      | Parcial | El vídeo no; la timeline repinta la pista y no oculta lo que no se ve                        |
| Proxies si hacen falta                  | No      | Aplazado a la fase 7                                                                         |
| Documentación al día                    | Parcial | §10 afirma que no se pierde nada al ocultar la página: fallo 4                               |
| Exportar a MP4                          | Parcial | Funciona, salvo con los fallos 1 y 2                                                         |

**Seguridad.** Un nombre de archivo con HTML se muestra como texto. Hay `nosniff`, `frame-ancestors`, `object-src` y
`base-uri`. Falta limitar los scripts por CSP, prevista para la fase 10, y HSTS.

## 4. Rendimiento con proyectos largos

Equipo de 4 núcleos compartido con otras pruebas y sin tarjeta gráfica: son cifras orientativas.

| Acción                            | 300 clips | 900 clips |
| --------------------------------- | --------- | --------- |
| Abrir                             | 1,5 s     | 2,2 s     |
| Bloqueo máximo al arrastrar       | 109 ms    | 343 ms    |
| Bloqueo máximo al cambiar el zoom | 150 ms    | 496 ms    |
| Bloqueo máximo al escribir        | 90 ms     | 131 ms    |
| Bloqueo máximo al mover todo      | 111 ms    | 828 ms    |

Con 300 va bien; con 900, a tirones. `TrackRow` crea todos los clips, también los que quedan fuera de la vista: 9600 elementos.
Pintar solo los visibles es la mejora con más efecto.

## 5. Defectos visuales

- Al desplazarse por un clip largo no se ve su nombre: queda fuera por la izquierda.
- Un clip de vídeo solo lleva una miniatura al principio; el resto es un bloque liso y cuesta orientarse.
- En el móvil, los tiradores de recorte ocupan buena parte de un clip corto seleccionado.

## 6. Lo que más se echa en falta

Comprobado que no existe. Por valor frente a esfuerzo:

| N.º | Carencia                                                              | Valor | Esfuerzo |
| --- | --------------------------------------------------------------------- | ----- | -------- |
| 1   | Copiar, pegar y duplicar clips                                        | Alto  | Bajo     |
| 2   | Mover, escalar y girar el título o la imagen sobre el monitor         | Alto  | Medio    |
| 3   | Importar subtítulos SRT                                               | Alto  | Bajo     |
| 4   | Encajar o rellenar el fotograma, y recortar el encuadre               | Alto  | Medio    |
| 5   | Separar el audio de un vídeo                                          | Alto  | Medio    |
| 6   | Soltar archivos del ordenador directamente en la timeline             | Medio | Bajo     |
| 7   | Recortar hasta el cabezal con una tecla                               | Medio | Bajo     |
| 8   | Reordenar y renombrar pistas                                          | Medio | Bajo     |
| 9   | Buscar y ordenar en la biblioteca                                     | Medio | Bajo     |
| 10  | Seleccionar con un recuadro y cambiar ajustes de varios clips a la vez | Medio | Medio    |

Después: mantener el tono al cambiar la velocidad, borde y sombra en los textos, y más tipos de letra.

## 7. Sin comprobar

- Safari, Firefox y teléfonos reales: solo Chromium, con tablet y móvil simulados.
- Equipos con tarjeta gráfica, archivos de varios GB o de horas, y exportaciones largas o en 4K.
- Lector de pantalla real.
- La suite e2e completa no se ha ejecutado: sí las unitarias, tipos, lint y las pruebas propias.
