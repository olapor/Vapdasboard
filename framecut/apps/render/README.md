# @framecut/render

Exporta proyectos a MP4 en el servidor. Chromium sin interfaz compone la imagen y mezcla el sonido con
`@framecut/engine`, igual que la vista previa; FFmpeg codifica lo que recibe por tuberías y nunca abre archivos de
usuarios. El diseño está en [ARCHITECTURE.md](../../ARCHITECTURE.md), apartados 6.3 y 9.

## En local, sin base de datos

```bash
pnpm --filter @framecut/render render proyecto.json carpeta-medios salida.mp4 [ajustes.json]
```

Cada archivo de la carpeta se llama como la clave de su recurso, con o sin extensión, y debe tener el tamaño que dice el
documento. Hacen falta `ffmpeg`, `ffprobe` y el Chromium de Playwright
(`pnpm --filter @framecut/render exec playwright-core install --only-shell chromium`). Como root, Chromium no puede
aislarse: solo para desarrollo, `RENDER_CHROMIUM_SANDBOX=false`.

## Worker

`pnpm --filter @framecut/render build` y después `start`. Todas las variables se validan al arrancar.

| Variable                                                           | Por defecto               | Para qué                                                   |
| ------------------------------------------------------------------ | ------------------------- | ---------------------------------------------------------- |
| `DATABASE_URL`                                                     | obligatoria               | Postgres con `supabase/migrations` aplicadas               |
| `RENDER_STORAGE_DIR`                                               | obligatoria               | `originales/<dueño>/<recurso>` y `salidas/`                |
| `RENDER_CONCURRENCY`                                               | 1                         | Trabajos a la vez. Cada uno aprovecha unos 4 núcleos       |
| `RENDER_POLL_SECONDS`                                              | 2                         | Espera entre consultas con la cola vacía                   |
| `RENDER_LEASE_SECONDS` / `RENDER_HEARTBEAT_SECONDS`                | 45 / 5                    | Reserva y cada cuánto se renueva                           |
| `RENDER_RETRY_BASE_SECONDS`                                        | 30                        | Primera espera entre intentos; cada una es 4 veces mayor   |
| `RENDER_WORK_DIR`                                                  | carpeta temporal          | Temporales. No compartir entre contenedores                |
| `RENDER_X264_PRESET` / `RENDER_X264_THREADS`                       | `medium` / 0              | Codificación. Con 0, x264 elige los hilos                  |
| `RENDER_MAX_DURATION_SECONDS`, `_PIXELS`, `_CLIPS`                 | 3600, 3840×2160, 5000     | Límites del proyecto                                       |
| `RENDER_MAX_OUTPUT_MB`, `_SOURCE_MB`, `_MEMORY_MB`                 | 8192, 4096, 6144          | Límites de archivos y de memoria                           |
| `RENDER_JOB_TIMEOUT_SECONDS` / `RENDER_STALL_TIMEOUT_SECONDS`      | 14400 / 180               | Tiempo total, y sin avanzar                                |
| `RENDER_FFMPEG_PATH`, `RENDER_FFPROBE_PATH`, `RENDER_CHROMIUM_PATH` | los del sistema           | Programas                                                  |
| `RENDER_CHROMIUM_SANDBOX`                                          | `true`                    | No quitar en producción                                    |

`SIGTERM` devuelve los trabajos a la cola sin gastar un intento y termina.

**Contenedor.** `docker build -f apps/render/Dockerfile .` desde la raíz de `framecut`. Se ejecuta sin privilegios. El
aislamiento de Chromium necesita espacios de nombres de usuario, que el perfil seccomp de Docker bloquea por defecto: hay
que darle uno que los permita (`--security-opt seccomp=…`), no desactivar el aislamiento. Además: `--memory`, un `/dev/shm`
de 1 GB (`--shm-size=1g`) y red limitada a la base de datos y al almacén.

## Pruebas

`pnpm --filter @framecut/render test` usa Chromium, FFmpeg y un Postgres temporal propio. Sin PostgreSQL instalado, las
de la cola se omiten y se avisa; `PG_BIN` indica dónde está. Medición:
`RENDER_BENCH=1 pnpm --filter @framecut/render exec vitest run bench --reporter verbose`.
