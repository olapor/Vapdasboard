# Relevo para otro asistente (ChatGPT Codex)

Copia todo lo de debajo de la línea y pégalo en Codex, con el repositorio `olapor/Vapdasboard` conectado.

---

Trabaja en el repositorio `olapor/Vapdasboard`, rama `claude/bold-einstein-szeyhr`, carpeta `framecut/`.
No toques lo que hay fuera de `framecut/`, salvo `render.yaml` y `.devcontainer/framecut`: en la raíz hay otra aplicación.
Háblame en español, corto y claro. El repositorio es público: ningún secreto en él.

FRAMECUT es un editor de vídeo en el navegador (Next.js 16, pnpm 10.28, TypeScript estricto). Lee primero
`framecut/README.md`, `framecut/ARCHITECTURE.md` y `framecut/docs/puesta-en-marcha-nube.md`.

**Objetivo: dejarlo publicado en un alojamiento gratuito y definitivo (Cloudflare Workers, plan Free) y guiarme.**

1. Comprueba si `framecut/apps/web/wrangler.jsonc` existe. Si no, añade `@opennextjs/cloudflare` y `wrangler` a la
   aplicación web, con `wrangler.jsonc`, `open-next.config.ts` (caché incremental de archivos estáticos) y
   `public/_headers`. Guía: https://opennext.js.org/cloudflare/get-started
2. Comprueba en `framecut/` que funciona: `pnpm install --frozen-lockfile`,
   `pnpm --filter @framecut/web build:cloudflare` y después, en `apps/web`, `npx wrangler dev`. Abre la página, pulsa
   «Probar con un ejemplo», exporta un vídeo y mira `/entrar`. El plan gratuito da 10 ms de CPU por petición.
3. Guíame paso a paso para conectar el repositorio en el panel de Cloudflare (Workers & Pages → Create application),
   con la rama de arriba, carpeta raíz `framecut/apps/web`, y dame la dirección final.
4. Después: que pasen `pnpm typecheck`, `pnpm lint`, `pnpm test`, `pnpm --filter @framecut/web build` y `pnpm e2e`.
5. Para encender las cuentas, guíame con Supabase según `docs/puesta-en-marcha-nube.md`. No contrates nada de pago
   ni me pidas claves en el chat.

Solo se ha probado en Chromium. La exportación ocurre en el dispositivo de quien usa la aplicación.
