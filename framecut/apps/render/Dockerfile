# syntax=docker/dockerfile:1
# Se construye desde la raíz del monorepo:
#   docker build -f apps/render/Dockerfile -t framecut-render .
# Antes de producción conviene fijar la imagen base por su resumen (node:…@sha256:…).
ARG NODE_IMAGE=node:22-bookworm-slim

FROM ${NODE_IMAGE} AS build
WORKDIR /src
RUN npm install --global pnpm@10.28.0
COPY package.json pnpm-workspace.yaml pnpm-lock.yaml tsconfig.base.json ./
COPY packages packages
COPY apps/render apps/render
RUN pnpm install --frozen-lockfile --filter @framecut/render... \
  && pnpm --filter @framecut/render build \
  && pnpm --filter @framecut/render deploy --legacy --prod /app

FROM ${NODE_IMAGE}
ENV NODE_ENV=production PLAYWRIGHT_BROWSERS_PATH=/opt/chromium
WORKDIR /app
COPY --from=build /app/package.json ./
COPY --from=build /app/node_modules node_modules
COPY --from=build /src/apps/render/dist dist
# La versión de Chromium la fija la de playwright-core. Con sus fuentes, los textos «serif» y «mono»
# usan Liberation, que está en la lista del motor.
RUN apt-get update \
  && apt-get install --yes --no-install-recommends ffmpeg tini \
  && node node_modules/playwright-core/cli.js install --with-deps --only-shell chromium \
  && rm -rf /var/lib/apt/lists/* \
  && useradd --system --create-home render \
  && install --directory --owner=render /datos
USER render
ENV RENDER_STORAGE_DIR=/datos
# tini recoge los procesos huérfanos y reenvía SIGTERM.
ENTRYPOINT ["tini", "--"]
CMD ["node", "dist/worker.js"]
