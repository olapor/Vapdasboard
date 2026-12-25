# FRAMECUT

Editor de vídeo en el navegador. **Terminadas las fases 1 y 2 de 10**: diseño y navegación, e importación de medios.

Hoy se pueden importar vídeo, audio e imágenes; crear, abrir, renombrar, duplicar y eliminar proyectos, y cambiar sus ajustes (formato, tamaño,
fotogramas por segundo y fondo) con deshacer, rehacer y autoguardado. Todavía **no** se pueden montar clips ni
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
