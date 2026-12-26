# Relevo para otro asistente (ChatGPT Codex)

Copia todo lo de debajo de la línea y pégalo en Codex, con el repositorio `olapor/Vapdasboard` conectado.

---

Trabaja en el repositorio `olapor/Vapdasboard`, rama `claude/bold-einstein-szeyhr`, carpeta `framecut/`.
No toques lo que hay fuera de `framecut/`, salvo `render.yaml` y `.devcontainer/framecut`: en la raíz hay otra aplicación.
Háblame en español, corto y claro. El repositorio es público: ningún secreto en él.

FRAMECUT es un editor de vídeo en el navegador (Next.js 16, pnpm 10.28, TypeScript estricto). Lee primero
`framecut/README.md`, `framecut/ARCHITECTURE.md` y `framecut/docs/puesta-en-marcha-nube.md`.

**Objetivo: dejarlo publicado en un alojamiento gratuito y definitivo (Cloudflare Workers, plan Free) y guiarme.**

1. La configuración de Cloudflare ya está (`apps/web/wrangler.jsonc`) y se ha probado en local con `wrangler dev`.
2. Guíame paso a paso para publicarlo siguiendo «Paso 3. Alojamiento» de `docs/puesta-en-marcha-nube.md`.
3. Si la compilación o la web fallan en Cloudflare, mira el registro y arréglalo. Ojo al límite de 10 ms de CPU.
4. Después: que pasen `pnpm typecheck`, `pnpm lint`, `pnpm test`, `pnpm --filter @framecut/web build` y `pnpm e2e`.
5. Para encender las cuentas, guíame con Supabase según `docs/puesta-en-marcha-nube.md`. No contrates nada de pago
   ni me pidas claves en el chat.

Solo se ha probado en Chromium. La exportación ocurre en el dispositivo de quien usa la aplicación.
6. Los subtítulos automáticos y los proyectos en la nube ya están integrados. La nube sigue apagada hasta poner las claves de R2.
