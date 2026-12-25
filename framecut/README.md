# FRAMECUT

Editor de vídeo en el navegador. **Terminada la fase 1 de 10**: diseño, estructura y navegación.

Hoy se pueden crear, abrir, renombrar, duplicar y eliminar proyectos, y cambiar sus ajustes (formato, tamaño,
fotogramas por segundo y fondo) con deshacer, rehacer y autoguardado. Todavía **no** se puede importar, editar ni
exportar vídeo. Los proyectos se guardan solo en el navegador donde se crean.

La arquitectura, las fases y las decisiones pendientes están en [ARCHITECTURE.md](./ARCHITECTURE.md).

## Desarrollo

Requiere Node 22 y pnpm 10.

```bash
pnpm install
pnpm dev        # http://localhost:3000
pnpm verify     # formato, tipos, lint, unitarias, compilación y extremo a extremo
```

Las pruebas de extremo a extremo necesitan Chromium: `pnpm --filter @framecut/web exec playwright install chromium`.
Se ejecutan contra la compilación de producción, así que `pnpm e2e` por separado requiere un `pnpm build` previo.
