# FRAMECUT · Arquitectura

Documento vivo. Describe lo que hay construido y lo que está previsto; cada apartado indica en qué
fase se implementa. Si el código y este documento se contradicen, es un error que hay que corregir.

**Estado actual: fases 1 a 5 terminadas. De la 6, la exportación local y el servicio de render, todavía sin conectar a la
nube. De la 7 y la 8, cuentas, proyectos en la nube y suscripciones: terminadas y probadas en local, apagadas hasta que
el propietario ponga las claves.**

---

## 1. Punto de partida

El repositorio contenía una aplicación ajena a este proyecto: _Caja Vapers_ (`/index.html`), un único
fichero HTML en funcionamiento. No se modifica. FRAMECUT vive entero en `/framecut`, con sus propias
dependencias, de modo que se puede extraer a un repositorio propio sin cambiar código
(`git subtree split --prefix=framecut`).

## 2. Principios

1. **El proyecto es un documento JSON.** Todo lo que el usuario edita está en él. Previsualización,
   exportación local y render en servidor son tres consumidores del mismo documento.
2. **El núcleo no conoce el navegador.** `@framecut/core` no importa React, DOM ni Node: se ejecuta
   igual en la interfaz, en un Web Worker y en el servidor de render.
3. **Todo cambio es un comando reversible.** No hay otra vía para modificar un proyecto abierto.
4. **El tiempo es entero.** Nunca se guardan segundos con decimales.
5. **El servidor decide.** Los límites que se muestran en la interfaz son informativos; cuotas, permisos
   y plan se comprueban siempre en el servidor.
6. **Los codecs se detectan, no se suponen.** Cada archivo se comprueba en el dispositivo real, con una
   alternativa definida si no se puede decodificar.
7. **Lo que no funciona no se muestra como si funcionara.** Sin botones decorativos ni datos ficticios.

## 3. Vista general

```
                    ┌────────────────────── NAVEGADOR ──────────────────────┐
                    │  Interfaz (React)                                     │
                    │     │ comandos            ▲ suscripciones selectivas  │
                    │     ▼                     │                           │
                    │  Sesión de edición ── documento + historial           │
                    │     │                     │                           │
                    │     ▼                     ▼                           │
                    │  Autoguardado        evaluate(doc, t) → FrameGraph    │
                    │     │                     │                           │
                    │     ▼                     ▼                           │
                    │  Repositorio         Workers: demux · decode ·        │
                    │  (IndexedDB / nube)  composición WebGL2 · export      │
                    └─────┬─────────────────────────────────────────────────┘
                          │ HTTPS                       │ PUT/GET con URL firmada
              ┌───────────▼───────────┐          ┌──────▼──────┐
              │ API Next.js           │          │ R2          │
              │ auth · cuotas · firma │          │ originales  │
              └───────────┬───────────┘          │ proxies     │
                          │                      │ exportados  │
              ┌───────────▼───────────┐          └──────▲──────┘
              │ Supabase              │                 │
              │ Postgres+RLS · cola   │◄──── trabajos ──┤
              └───────────▲───────────┘          ┌──────┴──────────────┐
                          │ webhooks             │ Servidor de render  │
                       Stripe                    │ FFmpeg nativo       │
                                                 └─────────────────────┘
```

## 4. Estructura de carpetas

```
framecut/
├─ packages/
│  ├─ core/                 Modelo, tiempo, comandos, historial. TypeScript puro.
│  │  └─ src/
│  │     ├─ time.ts         Unidad de tiempo y frecuencias de imagen
│  │     ├─ project/        Esquema validado, creación, migraciones de versión
│  │     └─ commands/       Comandos e historial (deshacer/rehacer)
│  ├─ engine/               Leer, componer, mezclar y exportar sobre WebCodecs y WebGL2. Sin React
│  └─ cloud/                Lógica de servidor: R2, análisis de archivos, planes y Stripe
├─ apps/
│  ├─ web/                  Aplicación Next.js
│  │   ├─ src/app/           Rutas (solo composición, sin lógica)
│  │   ├─ src/features/      projects/ · editor/ · account/ · plans/ · cloud/ · landing/
│  │   ├─ src/data/          Repositorios de proyectos: IndexedDB y nube
│  │   ├─ src/server/        Sesión, configuración y acceso a la nube. Nunca llega al navegador
│  │   ├─ src/proxy.ts       Renueva la sesión (en Next 16 sustituye a `middleware`)
│  │   ├─ src/i18n/          Textos en español e inglés
│  │   ├─ src/ui/            Componentes base de la identidad visual
│  │   └─ e2e/               Pruebas Playwright
│  └─ render/               Servicio de exportación: Node, Chromium y FFmpeg nativo. Con su Dockerfile
└─ supabase/migrations/     SQL de cuentas, proyectos, archivos, cuotas y cola de exportación
```

Regla de dependencias: `web → engine → core`, `render → engine → core` y `cloud → core`. Nunca al revés.

### Rutas

| Ruta                            | Contenido                                              | Fase |
| ------------------------------- | ------------------------------------------------------ | ---- |
| `/`                             | Proyectos: crear, abrir, renombrar, duplicar, eliminar | 1    |
| `/editor/[projectId]`           | Editor                                                 | 1    |
| `/inicio`                       | Presentación                                           | 7    |
| `/entrar`, `/registro`, `/recuperar`, `/auth/volver` | Acceso                            | 7    |
| `/cuenta`, `/planes`            | Cuenta, consumo y facturación                          | 7–8  |
| `/api/nube/*`, `/api/sesion`    | Proyectos, subidas y descargas                         | 7    |
| `/api/stripe/webhook`           | Avisos de Stripe                                       | 8    |
| `/api/ia`                       | Usos que quedan y peticiones a la API de Claude        | 9    |

## 5. Dependencias

| Dependencia             | Uso                          | Fase | Motivo                                                                                                  |
| ----------------------- | ---------------------------- | ---- | ------------------------------------------------------------------------------------------------------- |
| Next.js 16, React 19    | Aplicación                   | 1    | Requisito                                                                                               |
| TypeScript 6.0 estricto | Todo                         | 1    | La 7 existe, pero `typescript-eslint` exige < 6.1                                                       |
| Tailwind CSS 4          | Estilos                      | 1    | Requisito. Identidad definida como tokens en CSS                                                        |
| Zod 4                   | Esquema del proyecto         | 1    | Un documento cargado es entrada no fiable, también el local                                             |
| Immer                   | Comandos                     | 1    | Genera los parches inversos; evita escribir a mano el «deshacer» de cada comando                        |
| Zustand                 | Estado de la sesión          | 1    | Suscripción por selector: mover un clip no repinta el editor entero                                     |
| `idb`                   | IndexedDB                    | 1    | Envoltorio mínimo con promesas                                                                          |
| Radix UI                | Diálogos y menús             | 1    | Foco, teclado y ARIA correctos sin imponer estilo                                                       |
| react-resizable-panels  | Paneles                      | 1    | Separadores accesibles con teclado                                                                      |
| Vitest, Playwright, axe | Pruebas                      | 1    | Requisito; axe automatiza accesibilidad                                                                 |
| Mediabunny (MPL-2.0)    | Leer y escribir MP4/MOV/WebM | 2    | TypeScript puro sobre WebCodecs; lee por fragmentos sin cargar el archivo entero                        |
| Vite (solo desarrollo)  | Banco de pruebas             | 4    | Compila el motor en una página vacía para comprobar píxeles; no llega a producción. Ya venía con Vitest |
| @mediabunny/aac-encoder | AAC al exportar              | 6    | Chrome de Linux y Firefox no codifican AAC. MPL-2.0; lleva dentro el codificador de FFmpeg (LGPL-2.1)   |
| Fontsource              | Letras de los textos         | 5    | Doce familias libres (OFL 1.1; Permanent Marker, Apache 2.0) servidas con la aplicación                 |
| Transformers.js 4       | Subtítulos automáticos       | 9    | Whisper en el dispositivo, sin servidor ni coste. Apache 2.0; su motor, ONNX Runtime Web, MIT           |
| Supabase                | Cuentas                      | 7    | Requisito. `@supabase/ssr` guarda la sesión en cookies; solo se usa en el servidor                      |
| `pg` (solo desarrollo)  | Pruebas de base de datos     | 7    | Contra un Postgres temporal. R2 y Stripe se usan sin SDK: basta firmar peticiones                       |
| Stripe                  | Pagos                        | 8    | Requisito                                                                                               |

**FFmpeg.wasm no está en la lista.** Es lento, está limitado por la memoria de la pestaña y distribuir x264
al navegador implica obligaciones GPL. Solo se reconsiderará para formatos que nada más pueda leer. Del paquete de AAC
solo llega el codificador de sonido, en un archivo de 1,5 MB que se descarga al exportar y únicamente si hace falta.

## 6. Modelo de datos

### 6.1 Tiempo

Todas las posiciones y duraciones son enteros en **flicks** (1 s = 705 600 000 flicks). Esa cifra es
divisible exactamente por la duración de un fotograma a 23,976 · 24 · 25 · 29,97 · 30 · 50 · 59,94 · 60 fps
y por la de una muestra a 44,1 y 48 kHz. Con segundos en coma flotante, un proyecto a 29,97 fps acumula
error y aparecen cortes desplazados un fotograma. El margen de enteros exactos de JavaScript cubre unos
147 días de timeline. Las frecuencias se guardan como fracción (`30000/1001`), nunca como `29.97`.

### 6.2 Documento de proyecto

Definido con Zod en `packages/core/src/project/schema.ts`, que es la fuente de verdad. Resumen:

```ts
ProjectDocument {
  schemaVersion: 3
  id, name, createdAt
  settings: { width, height, frameRate: {num, den}, sampleRate, background }
  assets: Record<AssetId, Asset>
  tracks: Track[]                    // orden = orden de composición, de abajo arriba
}

Track {
  id, kind: 'video' | 'audio' | 'text', name, muted, hidden, locked
  clips: Clip[]
  transitions: { from: ClipId, to: ClipId, type, duration }[]
}

Clip = común + ({ kind: 'media', assetId, sourceIn, sourceOut, speed, audio, framing, chroma }
              | { kind: 'text', text: TextStyle, animation: { in, out } })
común {
  id, start, duration                // posición y duración en la timeline
  transform: { x, y, scale, rotation, opacity }
  color: { exposure, contrast, saturation, temperature, tint, highlights, shadows }
  curves: { master, red, green, blue }  // puntos { x, y } de 0 a 1; vacía, sin cambios
  blend                              // modo de fusión con lo de debajo
  effects: { type, amount }[]        // en orden de aplicación, uno de cada tipo como mucho
  keyframes: { [x | y | scale | rotation | opacity | volume]?: { time, value, curve }[] }
}
audio: { volume, fadeIn, fadeOut }   // volumen de 0 a 2; fundidos en flicks de la timeline
framing: { fit: 'contain' | 'cover' | 'stretch', crop: { left, top, right, bottom }, flipX, flipY, radius }
chroma: { color, tolerance, softness, spill } | null
```

Los tipos de `transform`, `color`, `effects` y `text` son los del FrameGraph (`frame/graph.ts`): lo que se guarda es lo
que recibe el compositor, sin conversiones por medio.

Invariantes: los clips de una pista van ordenados y no se solapan; `sourceOut > sourceIn`; con velocidad
constante, `duration = (sourceOut − sourceIn) / speed` redondeado; `fadeIn + fadeOut ≤ duration`; una transición une dos
clips que se tocan y no dura más que el más corto.

**Reglas de edición**, en `packages/core/src/timeline`:

- Colocar o mover un clip **sustituye** lo que haya debajo: lo recorta, lo parte o lo quita. Arrastrar enseña el
  resultado real antes de soltar, porque la vista previa ejecuta el mismo comando sin guardarlo.
- Recortar no invade a los vecinos ni pide más material del que tiene el original. Imágenes y textos no tienen límite.
- Cambiar la velocidad conserva el tramo de origen y ajusta la duración. Si crece, empuja lo justo a los siguientes.
- Un comando que no cabe entero (pista bloqueada o de otro tipo) no hace nada; nunca se aplica a medias.
- Cambiar los fps del proyecto recoloca los clips en la nueva rejilla.
- Añadir un texto desde la interfaz no sustituye nada: si no hay sitio en el cabezal, crea otra pista de texto.

**Keyframes.** Su tiempo es relativo al inicio del clip y **pueden quedar fuera de él**. Dividir o recortar conserva los
de la parte oculta, igual que el material del original: ningún fotograma cambia, tampoco con curva suave, y al alargar
el clip la animación vuelve entera. Cambiar la velocidad los estira con la imagen. `curve` da forma al tramo que va de
cada uno al siguiente. Una propiedad animada no tiene valor único: cambiarla crea o modifica el keyframe del cabezal, y
fuera del clip no se puede cambiar. Al quitar el último, la propiedad se queda como se veía.

**Transiciones.** Ocupan medio tramo a cada lado del corte, sin solapar los clips en la timeline.

- La duración va de 2 fotogramas a la del clip más corto. Con ese límite, dos transiciones seguidas nunca se pisan.
- En la transición se usa el material del original que queda fuera del clip. **Si no queda, la imagen se congela** en su
  primer o su último fotograma; nunca se piden tiempos fuera del original.
- El sonido hace siempre un fundido cruzado: de potencia constante entre sonidos distintos, y recto cuando el corte es la
  división de un mismo clip, porque ahí los dos lados son idénticos y la otra curva subiría 3 dB. Si al original no le queda sonido, el fundido
  termina en el propio corte en vez de cortarse de golpe. En pistas de audio es el único tipo que existe.
- Tras **cada** comando se revisan todas (`settleTransitions`, desde `execute`): se retiran las que ya no unen dos
  clips contiguos y se acortan las que no caben. Dividir un clip pasa la de su final a la segunda mitad; dos clips que
  cambian juntos de pista se la llevan.

**Fundidos de audio.** Van en los bordes del clip y se acortan con él. Un borde nuevo, creado al dividir o al sustituir
parte de un clip, no hereda fundido. `audioSegments` entrega la ganancia ya multiplicada (volumen, keyframes, fundidos y
fundido cruzado) como puntos unidos por rectas, con más puntos donde hay curva.

**Encuadre.** El recorte se refiere a la imagen tal como se ve, ya volteada, y el ajuste a lo que queda tras recortar:
recortar una imagen ajustada la hace crecer hasta volver a caber. `framedSize`, en el núcleo, da el tamaño que ocupa con
escala 1; quien necesite saber dónde cae una capa en el monitor debe usarla.

**Animación de entrada y salida.** La tienen los textos, los vídeos y las imágenes. `clipMotion` la calcula en `evaluate` y la suma a la transformación, así que convive con los
keyframes. Si las dos no caben, cede la de salida, sin cambiar lo guardado. Al dividir, cada mitad se queda la de su borde.

**Curva de velocidad.** Sustituye a la velocidad fija. Sus puntos están en instantes del **original**, no del clip, así que
recortar o dividir no la toca y ningún fotograma cambia de sitio. Entre dos puntos la velocidad crece en proporción
constante: es una recta en la escala logarítmica del editor y su integral tiene fórmula exacta. `timeline/speed-ramp.ts`
es el único sitio que convierte entre timeline y original (`sourceTime`, `timelineTime`, `speedAt`), con curva o sin ella;
imagen, sonido, ondas, miniaturas y silencios pasan por él. Cambiar la curva conserva el tramo usado y ajusta la duración.

**Filtros y plantillas.** No se guardan: al elegirlos escriben ajustes normales, que se pueden retocar. Un filtro
sustituye color, curvas y los efectos de aspecto (blanco y negro, grano y viñeta), y conserva los demás.

`schemaVersion` permite migrar documentos antiguos al abrirlos (`project/migrate.ts`). La versión 1, de las fases 1 a 3,
solo tenía clips de medios sin ajustes: se completan con valores que no alteran nada y se guardan como versión actual con el
siguiente cambio. La 2 pasa a la 3 del mismo modo. La 4 añadió la animación de los
clips de medios, los elementos (`image.element`) y los marcadores (`markers`). La 5
admite curvas de velocidad (`ramp`). La migración va de versión en versión. Un documento de una versión **posterior** a
la aplicación se rechaza con un mensaje claro: abrirlo podría destruir datos.

### 6.3 Base de datos (Fase 7)

SQL en `supabase/migrations`. Probada contra Postgres y, con la aplicación, a través de PostgREST y GoTrue.

| Tabla               | Contenido                                                                     | Escribe                         |
| ------------------- | ----------------------------------------------------------------------------- | ------------------------------- |
| `profiles`          | Una por usuario de `auth.users`. Las demás cuelgan de ella                    | Usuario, solo su nombre         |
| `projects`          | Resumen para el listado, copiado del documento al guardar                     | `create_project`, `save_project` |
| `project_documents` | `document jsonb` y `revision`                                                 | Las mismas                      |
| `project_versions`  | Copias: las 10 últimas y una diaria durante 30 días                           | `save_project`                  |
| `assets`            | Archivo, estado (`reserved → uploading → processing → ready` o `rejected`), análisis | Servidor                 |
| `asset_variants`    | Proxy, miniatura y onda. No descuentan cuota                                  | Servidor                        |
| `project_assets`    | Qué proyectos usan cada archivo                                               | Funciones de proyecto           |
| `plans`             | Límites como datos, marcados `provisional`                                    | Propietario                     |
| `stripe_customers`  | Cuenta de cada cliente de Stripe                                              | Servidor                        |
| `subscriptions`     | Una fila por suscripción de Stripe, no por cuenta                             | Webhook                         |
| `stripe_events`     | Eventos procesados, sin su contenido                                          | Webhook                         |
| `usage_ledger`      | Apuntes de bytes y segundos de render. Ni siquiera su dueño los modifica      | Servidor                        |
| `ai_requests`       | Cada uso de la IA: quién, cuándo, de qué tipo y cómo acabó. Sin textos        | Servidor                        |
| `ai_limits`         | Tope mensual de todas las cuentas juntas                                      | Propietario                     |
| `storage_deletions` | Objetos de R2 por borrar. Sobrevive a la cuenta                               | Disparadores                    |
| `render_jobs`       | Cola de exportación, con copia del documento. En su propia migración          | Servidor                        |

- **Cerrado por defecto.** RLS en todas, y las migraciones retiran los permisos que Supabase concede de serie a cada
  objeto nuevo: una tabla o función sin `grant` expreso no la usa nadie, tampoco la clave de servidor.
- **Los clientes no escriben en tablas**, llaman a funciones que toman la identidad de `auth.uid()`. Las de servidor
  reciben `p_owner` y solo las ejecuta `service_role`. Los auxiliares están en el esquema `private`, que la API no publica.
- **La clave de proyectos y archivos es (dueño, id)**, porque los ids nacen en el navegador. Las claves ajenas llevan
  siempre el dueño: relacionar filas de dos cuentas es imposible, no solo está prohibido.
- **Guardar** compara la revisión con la fila bloqueada. Los errores previstos usan SQLSTATE `PTxyz`, que PostgREST
  convierte en el estado HTTP, y un código estable como mensaje.
- **Cuotas.** Reservar bloquea la fila del perfil, así que las peticiones de una cuenta van en fila. Lo ocupado se suma de
  los propios archivos y no puede desviarse. Una subida abandonada caduca a las 24 horas.
- **Minutos de render.** `reserve_render_seconds(dueño, id del trabajo, segundos)` va en la transacción que encola el
  trabajo; `settle_…` o `release_…`, en la que lo deja en un estado final. Repetirlas no tiene efecto.
- **Borrado.** Un archivo se elimina con el último proyecto que lo usa. Cada fila borrada anota su objeto en la cola. Una cuenta con
  una suscripción viva no se puede borrar: se le seguiría cobrando.

`render_jobs` ya existe (`supabase/migrations`). Además de lo anterior guarda la reserva (`lease_token`,
`lease_expires_at`), `run_after` y la clave de salida. Las restricciones impiden estados incoherentes: solo un trabajo en
marcha tiene reserva, solo uno terminado tiene salida y solo uno fallido tiene código de error. El dueño lee sus filas,
pero no todas las columnas: hay que pedirlas por su nombre, porque `select *` se rechaza.

### 6.4 Archivos importados (Fase 2)

El documento describe cada archivo (`Asset`); el archivo está en IndexedDB, en el almacén `media`, con la misma
clave, junto a su miniatura y su forma de onda. Se eligió IndexedDB frente a OPFS porque guarda archivo y
referencia con las mismas transacciones y funciona igual en Safari; el navegador los lee por fragmentos, sin
cargarlos en memoria.

- **Análisis** en un Worker por archivo, dos a la vez. Cancelar es terminar el Worker.
- **El contenido manda.** El tipo se deduce de los bytes, no del nombre. La lista de formatos es explícita y
  excluye HLS: una lista de reproducción podría hacer que el navegador pidiera direcciones externas.
- **Códecs.** Se comprueba que el dispositivo puede decodificar el archivo antes de aceptarlo. Si no puede, se
  explica cuál falta. Si solo falla el audio, se importa sin sonido y se avisa.
- **Límites en dispositivo**: 4 GB, 6 horas, 16 384 píxeles por lado.
- **Limpieza.** Los proyectos duplicados comparten archivos. Los que ningún proyecto usa se borran al abrir la
  pantalla de proyectos, solo si no hay editores abiertos (Web Locks) y todos los documentos son legibles.

## 7. Edición: comandos e historial (Fase 1, base)

Un comando es un objeto serializable `{ type, payload }`. Al ejecutarlo:

1. se valida el contenido con su esquema;
2. el manejador modifica un borrador Immer;
3. Immer devuelve el documento nuevo, los parches y los parches inversos;
4. se añade una entrada al historial. Si nada cambió, no se añade.

- **Gestos continuos.** Arrastrar un control emite decenas de comandos con el mismo `mergeKey`; se funden en una
  sola entrada hasta que se cierra el gesto. Un arrastre = un «deshacer».
- **Coste.** Immer comparte estructura: modificar un clip crea referencias nuevas solo para él y sus
  contenedores, así que solo se repinta lo que cambió.

### Herramientas de montaje

- **Portapapeles** (`timeline/clipboard.ts`): vive mientras la aplicación está abierta y sirve entre proyectos. Pegar
  nunca pisa nada: busca una pista libre o crea otra. El sistema operativo no interviene.
- **Las que escuchan** (`core/timeline/sound-tools.ts`): quitar silencios, normalizar y bajar la música con la voz usan
  los picos guardados al importar. Son funciones puras, sin red ni modelos, y su resultado es un comando reversible.
- **Congelar fotograma**: lee ese fotograma del original, lo importa como imagen y lo inserta retrasando la pista.
- **Tira de fotogramas** (`timeline/filmstrip*`): un Worker decodifica solo fotogramas clave, de uno en uno y solo los
  que están a la vista. Se detiene al reproducir. Las pistas solo dibujan los clips cercanos a lo visible.
- **Elementos** (`editor/elements`): formas y pegatinas son dibujos propios en código. Al añadirlos se convierten en una
  imagen del proyecto, así que el compositor y la exportación no saben de ellos. El recurso guarda en `element` cómo se
  dibujó, y cambiar un color lo vuelve a dibujar y sustituye el recurso con `clips.replaceMedia`.
- **Sonidos** (`editor/sounds`): los genera `apps/web/scripts/sonidos/generar.py` y están en `public/sonidos`. No se
  precargan: cada uno se descarga al escucharlo o añadirlo, y desde entonces es un archivo más del proyecto.
- **Plantillas de proyecto** (`projects/templates.ts`): datos con los tiempos en compases de su música, que `montage.ts`
  convierte en comandos. Un hueco es una imagen dibujada con `element.kind = 'slot'`; al reemplazarla conserva el sitio,
  el encuadre, los efectos y las transiciones. Si el vídeo dura menos que el hueco, el clip se acorta.
- **Proyecto de ejemplo** (`projects/sample-project.ts`): se monta con los mismos comandos que usaría una persona. Sus
  vídeos y su música son propios, generados con `apps/web/scripts/ejemplo`: no hay licencias de terceros.

## 8. Previsualización (Fase 4)

`evaluate(doc, t)` es una función pura del núcleo que devuelve un **FrameGraph**: qué capas hay en el instante
`t`, qué fotograma de qué origen, y con qué transformación y efectos ya interpolados. Es la frontera que separa
timeline, previsualización y render.

Hay un Worker para la imagen y otro para el sonido: la interfaz no espera a ninguno. Los dos leen los archivos
directamente de IndexedDB. El código está en `packages/engine` (`render`, `frames`, `audio`) y en
`apps/web/src/features/editor/preview`.

**Imagen.** Dos piezas, ambas sin saber nada de la interfaz y utilizables también desde la página:

- `createCompositor(canvas)` dibuja un FrameGraph en WebGL2. Es determinista (el grano sale del instante, no del azar)
  y no depende del tamaño de salida. Una capa sin cambios conserva sus píxeles exactos.
- `createSceneRenderer({ canvas, load })` le une los medios. `render` da el fotograma exacto en cualquier orden;
  `renderNext`, igual de exacto, avanza decodificando cada fotograma una vez, para exportar; `renderLive` nunca espera.

Los efectos se aplican a la capa antes de colocarla, y los textos se maquetan siempre a 1080 líneas y se escalan: el
salto de línea no cambia con el tamaño del monitor. Todas las cachés tienen límite y cada fotograma se cierra.

**Orden dentro de una capa**: encuadre, croma, color, curvas, efectos, colocación con sus esquinas y, por último, fusión.
El efecto `backdrop` no toca la capa: dibuja antes, detrás de ella, una copia desenfocada que llena el proyecto. Solo si
alguna capa tiene un modo de fusión se compone en una superficie aparte, porque del lienzo no se puede leer.

**Letras.** `packages/engine/src/fonts.css` las declara para la web y para el servidor. `loadTextFonts` descarga las que usa
el documento, y solo los caracteres necesarios, antes de dibujar. `serif` y `mono` son del sistema y pueden variar.

**Sonido.** `createAudioMixer` mezcla `audioSegments(doc)` con aritmética propia, en vez de con nodos de Web Audio: la
exportación usa la misma mezcla y suena igual. Al cambiar la velocidad **se conserva el tono** (`time-stretch.ts`, WSOLA:
repite u omite trozos de 40 ms eligiendo los que continúan la onda); se puede desactivar en cada clip. No hay limitador:
si la suma pasa del máximo, se recorta.

**Reproducción.**

- **Reloj maestro**: el de `AudioContext`, contando el retardo de la salida. Si la imagen se retrasa se descartan
  fotogramas, nunca audio.
- **Nada se renderiza por adelantado.** El sonido se mezcla con un segundo de antelación; al editar en marcha se
  rehace desde 0,12 s después. La imagen se compone al vuelo, y también refleja un gesto a medias.
- Al buscar solo se atiende la última petición. Buscar en marcha sigue desde el sitio nuevo; ir fotograma a fotograma
  pausa. Al llegar al final se para y se queda el último fotograma. Con la página oculta, se pausa.
- El lienzo tiene los píxeles que se ven, sin pasar del tamaño del proyecto.
- **Sin tarjeta gráfica** los fotogramas se convierten a RGBA antes de subirlos: mismos píxeles, menos espera.
  Sin WebGL2, o si un archivo falta o no se puede leer, el monitor lo dice.
- **Archivos que el dispositivo no puede decodificar**: hoy se rechazan al importar, con la causa. Desde la Fase 7
  el servidor podrá generar un proxy.

**Medido** en un equipo de 4 núcleos **sin GPU** (WebGL por software), dos vídeos de 1080p30 visibles a la vez en un
monitor de 810×456: entre 27 y 30 imágenes distintas por segundo, con esperas de hasta 0,1 s. Imagen y sonido difieren
menos de 30 ms. Se repite con `E2E_PERF=1 pnpm exec playwright test fluidez`. Falta medirlo en teléfonos reales.

### Subtítulos automáticos

`transcribe.worker.ts` mezcla el proyecto con el mismo código que la vista previa, lo baja a 16 kHz y se lo pasa a
Whisper base por tramos de hasta 30 s, sin los silencios. El sonido no sale del dispositivo.

- El modelo (unos 80 MB) se descarga de Hugging Face, fijado a una versión, solo cuando se pide y con aviso. El motor
  WebAssembly (14 MB) lo sirve la propia aplicación; ni uno ni otro van en la carga inicial ni en el service worker.
  Los dos se guardan en la caché `framecut-voz-1`, que se puede borrar desde el mismo cuadro.
- `onnxruntime-web/webgpu` se sustituye en `next.config.ts` por la versión para el procesador: pesa la mitad y con el
  modelo cuantizado no se pierde nada. Trabaja con un solo hilo, porque la página no está aislada (COOP y COEP).
- Todo lo que decide es puro y está en `core/subtitles/transcript.ts`: dónde cortar cada tramo, qué descartar y cómo
  repartir las palabras en subtítulos.
- `clip.words` guarda cuándo empieza cada palabra. Si al editar el texto cambia el número de palabras, se deja de usar.
- `clip.highlight` resalta la palabra que suena. `core/frame/spoken-word.ts` dice cuál es, con `words` o repartiendo la
  duración, y `text-image.ts` la dibuja: se ve igual en la vista previa y al exportar. Las plantillas están en
  `core/project/caption-styles.ts`. El árabe y el hebreo se dibujan sin resaltar.
- Cuando la política de seguridad limite `connect-src`, tendrá que admitir `huggingface.co` y `*.hf.co`.

## 9. Exportación (Fase 6)

|                     | Local                                     | Servidor                |
| ------------------- | ----------------------------------------- | ----------------------- |
| Codificador         | WebCodecs, si el dispositivo admite H.264 | FFmpeg nativo (libx264) |
| Coste para FRAMECUT | Ninguno                                   | CPU por minuto          |
| Límite              | Memoria, batería, pestaña abierta         | Cuota del plan          |

### Local

El motor expone `exportMp4({ document, settings, load, writable, onProgress })`; la interfaz está en
`apps/web/src/features/editor/export`. Todo ocurre en un Worker que recibe una copia del documento: se puede seguir
editando, y cancelar es terminarlo. La reproducción queda en pausa, para no competir por el decodificador.

- **Imagen.** El mismo compositor que el monitor, fotograma a fotograma con `renderNext`. La conversión a NV12, BT.709 y
  rango limitado, la hace un shader propio: si se deja al navegador, Chromium etiqueta el archivo como rango completo y
  los colores cambian según el reproductor. Perfil High si el dispositivo lo admite, y fotograma clave cada 2 s.
- **Tiempo.** Cada marca sale del número de fotograma, nunca de sumar duraciones. A 29,97 la pista usa 1/30000 s.
- **Sonido.** La mezcla de §8, recortada a ±1, en AAC estéreo de 48 kHz. Todo codificador AAC añade un silencio al
  principio y no todos lo declaran: se mide con una señal conocida antes de empezar y se descuenta. Si el navegador no
  codifica AAC, o su retardo no se puede medir, se usa `@mediabunny/aac-encoder`.
- **Archivo.** MP4 con el índice delante, cuyo hueco se reserva al empezar. Se escribe por trozos de 4 MB: en el archivo
  que elija el usuario si el navegador lo permite; si no, en uno temporal del almacén privado (OPFS) que después se
  descarga; y si tampoco, en memoria, con un máximo de 256 MB. Los temporales de una pestaña que se cerró a mitad se
  borran al volver a abrir el editor.
- **GIF** (`exportGif`, en `export/gif`). Compone al doble de tamaño y promedia. De cada fotograma solo escribe el
  rectángulo que cambia, con su propia paleta de 255 colores y un tramado fijo que no parpadea; lo quieto queda
  transparente o, si no cambia nada, alarga el fotograma anterior. Solo guarda en memoria una imagen y medio mega de
  archivo. Hasta 30 segundos, 800 px de lado y 20 fps; no necesita H.264. El peso que se anuncia es orientativo.
- **Fallos.** Antes de empezar se comprueba el códec con esos ajustes, el espacio y que no falte ningún archivo. Una capa
  ilegible detiene la exportación: nunca se deja fuera en silencio. Si se pierde la tarjeta gráfica se espera hasta 10 s
  y se repite ese fotograma. Cada causa tiene su código y su texto.
- **Compilación.** Turbopack repite mediabunny en varios trozos al fundir módulos, y entonces deja de funcionar. Por eso
  `next.config.ts` desactiva `turbopackScopeHoisting`.

**Medido** en un equipo de 4 núcleos compartidos, **sin GPU** y con el codificador por software. Frente al monitor, la diferencia media es de 1 a 2,5 niveles de 255, casi toda del codificador. Imagen y sonido
difieren menos de 0,1 ms cuando los fps coinciden con los del original. Falta probarlo en Safari, en Firefox, con
codificadores de hardware y en teléfonos reales.

### Servidor

El servicio está en `apps/render`. Se puede usar ya en local; atender a usuarios depende de los originales en la nube
(Fase 7). Lo que cambiará entonces es la implementación de `MediaStorage`: hoy es una carpeta en disco.

**Coherencia visual.** Chromium sin interfaz compone con `createSceneRenderer` y `renderNext`, lee el lienzo con el mismo
conversor a NV12 que la exportación local y mezcla con `createAudioMixer`. FFmpeg solo codifica. Reescribir los efectos
como filtros suyos habría dado otra imagen.

```
documento ─► validar y limitar ─► Chromium (página local) ─► servidor local ─► FFmpeg ─► ffprobe ─► almacén
                                   compone y mezcla          sin guardar       x264+AAC   verifica
```

- **Sin película en memoria ni en disco.** La página envía un fotograma mientras compone el siguiente y no pasa de ahí: el
  servidor responde cuando FFmpeg lo ha aceptado. Solo se escribe el MP4.
- **Se comprueba antes de darlo por bueno**: códecs, perfil, tamaño, fps, fotogramas, duraciones, color e índice delante.
- **Procesos.** Un Chromium por trabajo. Al terminar, cancelar o fallar se cierran él y FFmpeg y se borra la carpeta
  temporal; si matan al worker, los dos acaban solos y el siguiente arranque borra lo que quedara.

**Cola.** Sobre Postgres (`SELECT … FOR UPDATE SKIP LOCKED`), sin Redis. Tabla en §6.3.

```
queued → running → succeeded
   │        ├────→ failed
   │        ├────→ queued     fallo pasajero o worker caído, con espera creciente; apagado, sin ella
   └────────┴────→ canceled
```

- Cada intento tiene una **reserva** con clave propia y caducidad. Toda escritura la exige, en una sola sentencia: quien la
  ha perdido no puede cambiar nada. La clave forma parte de la ruta de salida, así que tampoco pisa el archivo de otro.
- El **latido** (5 s) renueva la reserva y guarda el progreso en la misma escritura. Si el trabajo se ha cancelado, no
  renueva nada, y el worker lo detiene.
- **Reintentos** solo de fallos pasajeros, hasta 3 intentos: 30 s, 2 min… Un documento no válido, un medio ilegible o un
  límite superado fallan a la primera. Al trabajo se guarda un código; el detalle, solo en los registros.
- `SIGTERM` devuelve el trabajo a la cola sin gastar un intento.
- Previsto en la Fase 8: reservar los segundos de la cuota al encolar y liquidarlos al terminar.

**Seguridad.** Los medios solo los abre Chromium, con su aislamiento activado; FFmpeg recibe píxeles y muestras. Chromium
usa como proxy el servidor local del trabajo, que rechaza todo lo que no sea su página: no alcanza internet ni otros
puertos de la máquina. Ese servidor escucha en `127.0.0.1`, en un puerto y una ruta al azar. Los programas se lanzan sin
intérprete, sin variables con claves, y con límites de tiempo, de inactividad y de memoria.

**Medido** en 4 núcleos compartidos con otras tareas y **sin GPU**, 10 s a 1080p30 y 8 Mb/s, preajuste `medium`:

| Proyecto                                   | Tiempo | CPU por minuto exportado | Memoria máxima |
| ------------------------------------------ | ------ | ------------------------ | -------------- |
| Un vídeo sin ajustes                       | 38 s   | 11 min                   | 1,0 GB         |
| Dos vídeos con color, transición y título  | 52 s   | 17 min                   | 1,1 GB         |

El 85 % es Chromium imitando la tarjeta gráfica. Frente a lo que dibuja la vista previa, la luminancia da un SSIM de 0,995
o más a 12 Mb/s y 638×360. Falta probarlo con GPU y construir la imagen del contenedor.

## 10. Persistencia

`ProjectRepository` es una interfaz con una implementación por medio: IndexedDB, donde se edita siempre, y la nube (§11).

- **Autoguardado** 600 ms después del último cambio y al ocultar la página. El estado que se muestra es el real. Si la
  página se cierra antes, lo pendiente queda en `localStorage` y se guarda al volver, salvo que otra pestaña haya
  guardado algo entretanto (`data/rescue.ts`). Un documento que no se podría volver a abrir no se guarda.
- **Control de revisión.** Guardar exige la revisión leída. Si otra pestaña guardó antes, se detiene y se avisa;
  nunca se sobrescribe en silencio.
- Sin cuenta, los proyectos están solo en ese navegador, y la interfaz lo dice.

## 11. SaaS y seguridad (Fases 7, 8 y 10)

El código de servidor está en `packages/cloud`, sin Next ni React, y en `apps/web/src/server`. Un empaquetado para el navegador
que los importe falla.

**Encendido.** `readCloudConfig` lee las variables al arrancar. Cuatro partes: cuentas, proyectos en la nube,
suscripciones e IA, que necesita cuentas y suscripciones. Sin variables no hay nube ni botones que la mencionen; a medias, esa parte queda apagada y el registro dice qué
falta. Una clave secreta en una variable `NEXT_PUBLIC_` detiene el arranque.

**Sesión.** El navegador no habla con Supabase ni recibe claves: solo tiene una cookie `HttpOnly`, `SameSite=Lax` y `Secure`.
`proxy.ts` la renueva y no autoriza nada; cada página, acción y ruta pregunta a Supabase quién es (`currentUser`), así que una
sesión cerrada en otro sitio deja de valer al momento.

- Registro, recuperación y reenvío responden lo mismo exista o no la cuenta. También ante el límite de envíos, que solo
  salta con cuentas que existen.
- El destino tras entrar sale de una lista cerrada (`safeDestination`), y los enlaces del correo se forman con `SITE_URL`,
  no con la cabecera `Host`.
- Cambiar la contraseña exige la actual o un enlace de recuperación de hace menos de 15 minutos, y cierra las demás sesiones.
- Las rutas `/api/nube` exigen sesión, que la escritura salga de esta web y que la cuenta sea la que la página cree.
- **Sin conexión.** El service worker guarda `/` y el editor, que se componen sin mirar quién ha entrado, y los archivos de la versión. La cuenta
  se pregunta a `/api/sesion`, que nunca se guarda.

**Sincronización** (`features/cloud/sync.ts`). Se edita siempre en el dispositivo; la nube es una copia de los proyectos que
el usuario sube, uno a uno. Por cada uno se anota qué revisión de aquí y de allí eran iguales:

| Aquí       | En la nube | Qué se hace                                                                      |
| ---------- | ---------- | -------------------------------------------------------------------------------- |
| Cambió     | Igual      | Se sube solo                                                                     |
| Igual      | Cambió     | Se avisa, y «Traer los cambios» lo baja                                          |
| Cambió     | Cambió     | No se toca nada. «Conservar las dos» guarda lo de aquí como otro proyecto y después baja |
| Cualquiera | Borrado    | Vuelve a ser un proyecto local. No reaparece en la nube sin pedirlo              |

Los dos lados repiten la comprobación al guardar (revisión esperada). Los archivos se bajan antes que el documento: si algo
falla, aquí no ha cambiado nada. La miniatura y la onda no viajan, se rehacen.

- **Subidas.** El cliente pide permiso → el servidor comprueba sesión y proyecto, y reserva la cuota → abre una subida multiparte con una clave
  aleatoria → firma cada parte durante 15 minutos, con su tamaño exacto → el cliente envía las partes a R2 → el servidor
  la cierra y contrasta el tamaño real → después de responder, deduce el tipo de los bytes y analiza el contenido. Hasta entonces el recurso
  no se puede usar. Todas son multiparte, también las pequeñas: al cancelarla dejan de valer las URL ya entregadas.
- **Descargas** solo con URL firmada de 10 minutos y tras comprobar la propiedad. El bucket no es público, y el tipo que recibe el
  navegador es el comprobado, no el declarado.
- **Análisis sin servidor aparte.** `createDemuxProbe` lee de R2 solo los tramos que necesita y saca formato, códecs, tamaño y duración
  con mediabunny, sin disco ni programas externos: así cabe en Workers. Un archivo por petición, con lecturas y tiempo
  limitados. No decodifica: uno con la imagen dañada por dentro pasa, y falla al abrirlo en el editor. Lo que se
  interrumpa lo retoma la siguiente consulta. En las pruebas, `ffprobe` confirma cada resultado. Un MP4 de media hora
  gasta unos 30-45 ms de CPU (medido en Node), más de lo que promete el plan gratuito.
- **Limpieza de R2** tras cada borrado o subida, sin tareas programadas (`afterCleanup`).
- **HEIC** se rechaza al subir: no se puede comprobar.
- **FFmpeg procesa entrada hostil**: contenedor sin privilegios, sin red durante el proceso, protocolos
  restringidos a `file`, y límites de CPU, memoria y tiempo.
- **Stripe**: Checkout y portal alojados. El plan cambia únicamente por webhook con firma verificada e idempotente. Un evento
  atrasado no pisa a uno posterior, y si dos del mismo segundo se contradicen se pregunta a Stripe;
  la página de «pago correcto» no concede nada.
- **Planes** Free, Creator, Pro y Studio como filas de la tabla `plans` (almacenamiento, minutos, resolución,
  duración). Los valores se deciden en la Fase 8.
- **IA** (`packages/cloud/src/ai`, `features/ai`). Solo viaja el texto de los subtítulos, y vuelve a la página: el servidor
  no lo guarda ni lo registra. `reserve_ai_request` comprueba plan, cuota y tope global y apunta el uso **antes** de llamar;
  `close_ai_request` lo devuelve si no se ha cobrado. Lo cobrado que no sirvió no cuenta para la persona, pero sí para el tope.
- **Lo que contesta la IA no es de fiar**, porque el texto que lee tampoco. Va como datos, aparte de las instrucciones; la
  respuesta sigue un esquema y se valida; nada se pinta como HTML, y los momentos son índices de tramos enviados, no
  tiempos inventados. No tiene herramientas: lo peor que puede hacer un subtítulo malicioso es dar un mal texto, que se
  revisa antes de aplicarlo.
- **Cabeceras** básicas desde la Fase 1; CSP completa con nonce en la Fase 10.

## 12. Identidad visual

El punto de partida es el borde de la película de cine: los códigos ámbar impresos junto a las perforaciones,
que el montador usaba para localizar cada corte.

- **Grises neutros, sin tinte.** No es estética: un entorno coloreado altera la percepción del color del vídeo.
- **Ámbar de borde** para foco, selección, acción principal y los datos técnicos impresos bajo el fotograma.
- **Un color por tipo de pista** (vídeo, audio, texto), siempre acompañado de etiqueta.
- **Archivo**, con su eje de anchura: expandida para marca y títulos, normal para la interfaz. Alojada
  con la aplicación, sin peticiones a terceros.
- **Símbolo**: un fotograma partido por un corte en diagonal, con las mitades desplazadas.

| Ancho       | Distribución                                                                               |
| ----------- | ------------------------------------------------------------------------------------------ |
| ≥ 1024 px   | Medios · monitor · inspector arriba; timeline abajo. Paneles redimensionables y ocultables |
| 640–1023 px | Monitor y panel lateral con pestañas; timeline abajo                                       |
| < 640 px    | Monitor arriba; un panel visible y barra de pestañas inferior. En horizontal, lado a lado  |

Accesibilidad: WCAG 2.2 AA; todo utilizable con teclado; `F6` recorre los paneles; objetivos táctiles de 44 px;
se respeta `prefers-reduced-motion`.

### Idiomas

Español e inglés, en `apps/web/src/i18n`. Los textos son objetos tipados: `es.ts` define la forma y a `en.ts` no le
puede faltar ninguno, o no compila. El idioma sale de la elección guardada en una cookie o, si no la hay, del
navegador. El núcleo no contiene textos de interfaz: devuelve identificadores que la interfaz traduce.

## 13. Plan de pruebas

| Nivel                    | Herramienta               | Qué cubre                                                                                              |
| ------------------------ | ------------------------- | ------------------------------------------------------------------------------------------------------ |
| Núcleo                   | Vitest                    | Tiempo exacto, esquema, y que `deshacer(ejecutar(doc)) = doc` para cada comando                        |
| Datos                    | Vitest + `fake-indexeddb` | Repositorio, conflictos de revisión, documentos dañados                                                |
| Extremo a extremo        | Playwright                | Flujos reales en escritorio, tablet y móvil                                                            |
| Accesibilidad            | axe en Playwright         | Cada pantalla y diálogo, más recorridos solo con teclado                                               |
| Motor (F2–F6)            | Vitest + Playwright       | Archivos generados con FFmpeg: códec, FPS variable, rotación, sin audio, corruptos                     |
| Previsualización (F4–F5) | Playwright                | Píxeles de cada ajuste, efecto y transición; volumen, cortes y sincronía medidos en la salida de audio |
| Exportación (F6)         | Playwright + `ffprobe`    | Duración, FPS y códec exactos; fotogramas comparados con la previsualización                           |
| Servidor (F7–F8)         | Vitest + Postgres real    | Usuario A no accede a nada de B; webhooks repetidos, desordenados o falsos                             |

Las pruebas de `packages/cloud` levantan su propio Postgres (`/usr/lib/postgresql` o `PG_BIN`) y usan FFmpeg. Si falta alguno, se
omiten con un aviso; con `FRAMECUT_REQUIRE_SERVICES=1`, fallan. R2 se sustituye por un servidor local que comprueba las firmas.

`pnpm e2e:nube` prueba la aplicación compilada con la nube encendida contra Postgres, **GoTrue y PostgREST auténticos** (se
descargan de sus publicaciones, comprobando su huella). R2, Stripe, la API de Claude y el correo son sustitutos locales. Nada de eso forma
parte de la aplicación. `pnpm --filter @framecut/web e2e:nube:cloudflare` repite lo mismo sobre `wrangler dev`, tras `build:cloudflare`;
`e2e:cuentas:cloudflare`, solo con las claves de Supabase. Queda por comprobar contra los servicios reales: el recorrido completo de Google, el CORS de R2, el pago de
Stripe, la calidad de lo que contesta la IA y la entrega de correos.

`pnpm verify` ejecuta tipos, lint, unitarias, compilación y extremo a extremo. Ninguna fase se cierra si falla.
Chromium es el único navegador probado hasta ahora; Safari y Firefox están pendientes y son
imprescindibles antes del lanzamiento, porque sus códecs difieren.

## 14. Fases y decisiones

| Fase                     | Se cierra cuando…                                                              | Prioridad   |
| ------------------------ | ------------------------------------------------------------------------------ | ----------- |
| 1 Diseño y navegación    | Se crean, abren y conservan proyectos; el editor se adapta a los tres tamaños  | Núcleo      |
| 2 Importación            | Un archivo real entra con metadatos, miniatura y onda, y sigue ahí al recargar | Núcleo      |
| 3 Timeline               | Se corta, recorta y mueve con precisión de fotograma, todo reversible          | Núcleo      |
| 4 Previsualización       | 1080p30 con dos pistas, fluido y con audio sincronizado                        | Núcleo      |
| 5 Audio, texto y efectos | Cada efecto se ve igual parado, en reproducción y con keyframes                | Núcleo      |
| 6 Exportación            | `ffprobe` confirma lo pedido y la imagen coincide con la previsualización      | Núcleo      |
| 7 Cuentas y nube         | Las pruebas de aislamiento entre usuarios pasan                                | Negocio     |
| 8 Suscripciones          | El plan solo cambia por webhook y las cuotas se aplican en servidor            | Negocio     |
| 9 IA                     | Textos, correcciones, traducciones y cortos, probados con la API de verdad | Expansión   |
| 10 Lanzamiento           | Carga, auditoría de seguridad, copias restauradas de verdad, monitorización    | Lanzamiento |

Decisiones que necesitan respuesta del propietario:

| #   | Decisión                                                                             | Recomendación                                   | Antes de |
| --- | ------------------------------------------------------------------------------------ | ----------------------------------------------- | -------- |
| D1  | Dónde vive el código: el repositorio actual es **público** y compartido con otra app | Repositorio privado propio                      | Fase 7   |
| D3  | Composición en servidor: mismos shaders, o filtros de FFmpeg                         | **Resuelta: mismos shaders** (§9)               | Fase 6   |
| D4  | Alojamiento del render: contenedores bajo demanda o servidor fijo                    | Bajo demanda: coste cero sin trabajos           | Fase 6   |
| D5  | Precios y límites de los cuatro planes                                               | Con costes medidos en la Fase 6                 | Fase 8   |
| D6  | Licencias de patentes H.264/AAC en un producto comercial                             | Consulta con asesoría legal                     | Fase 8   |

**Criterio de costes del propietario:** abaratar al máximo. Proyectos y vídeos viven en el dispositivo y se exportan en
él. La nube y el render en servidor son opcionales: la aplicación debe funcionar entera sin ellos, y solo se activan
si un plan de pago cubre su coste.

## Copias de seguridad y aplicación instalable

- **Copia (`apps/web/src/data/backup.ts`)**: un archivo `.framecut` con la firma, la versión, un índice JSON y los medios
  sin recomprimir. Se crea y se abre por trozos, sin cargarla en memoria. Al abrirla se valida entera antes de guardar
  nada y se añade como proyecto nuevo, con identificadores nuevos: nunca sustituye a otro.
- **Sin conexión**: `pnpm build` genera `public/sw.js` con la lista exacta de archivos de esa versión. Las páginas se
  piden primero a la red, y se usan las guardadas si falla. `/editor/sin-conexion` sirve para abrir cualquier proyecto,
  porque el servidor no los conoce. El service worker solo se activa en la versión de producción.
- **Instalable**: con el botón «Instalar» en los navegadores que lo permiten, y con instrucciones en iPhone y iPad.
