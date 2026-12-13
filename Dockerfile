# syntax=docker/dockerfile:1

# ---- Build stage: install dev dependencies and build the React frontend ----
FROM node:24-alpine AS build
WORKDIR /app

ENV NPM_CONFIG_UPDATE_NOTIFIER=false

COPY package.json package-lock.json ./
RUN npm ci --include=dev

COPY client ./client
COPY server ./server
COPY shared ./shared
COPY vite.config.js ./
RUN npm run build

# Drop build-only packages from node_modules for the runtime image.
RUN npm prune --omit=dev

# ---- Runtime stage: Express API + built frontend on one origin ----
FROM node:24-alpine AS runtime
WORKDIR /app

ENV NODE_ENV=production
ENV PORT=8787
ENV NPM_CONFIG_UPDATE_NOTIFIER=false
# SQLite accounts/vault live here. On Railway/Render mount a persistent
# volume at this path (or set DATA_DIR elsewhere) so accounts survive deploys.
ENV DATA_DIR=/app/data

COPY --from=build --chown=node:node /app/package.json /app/package-lock.json ./
COPY --from=build --chown=node:node /app/node_modules ./node_modules
COPY --from=build --chown=node:node /app/server ./server
COPY --from=build --chown=node:node /app/shared ./shared
COPY --from=build --chown=node:node /app/client/dist ./client/dist

RUN mkdir -p /app/data && chown node:node /app/data

USER node
EXPOSE 8787

HEALTHCHECK --interval=30s --timeout=5s --start-period=15s --retries=3 \
  CMD wget -qO- "http://127.0.0.1:${PORT}/api/health" >/dev/null || exit 1

CMD ["node", "server/index.js"]
