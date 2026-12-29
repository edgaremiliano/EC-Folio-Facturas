FROM node:24-bookworm-slim AS build
WORKDIR /build
COPY package.json package-lock.json ./
RUN npm ci --include=dev --no-fund --no-audit
COPY app/ ./app/
COPY cloud/ ./cloud/
COPY lib/ ./lib/
COPY public/ ./public/
COPY server/ ./server/
COPY tools/ ./tools/
COPY index.html portal.html tsconfig.json ./
RUN npm run typecheck && npm run build

FROM node:24-bookworm-slim
WORKDIR /app
RUN mkdir -m 700 /app/datos && chown node:node /app/datos
COPY --from=build --chown=node:node /build/folio.cjs ./
COPY --from=build --chown=node:node /build/web/ ./web/
USER node
CMD ["node", "folio.cjs"]
