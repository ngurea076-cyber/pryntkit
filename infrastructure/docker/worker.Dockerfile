# Production image for background workers (email now; rendering/export in Phase 6).
#   docker build -f infrastructure/docker/worker.Dockerfile -t pryntkit-worker .
FROM node:22-alpine AS build
RUN corepack enable
WORKDIR /repo
COPY . .
RUN pnpm install --frozen-lockfile \
 && pnpm --filter @pryntkit/worker... build \
 && pnpm deploy --filter @pryntkit/worker --prod --legacy /out

FROM node:22-alpine
ENV NODE_ENV=production
WORKDIR /app
COPY --from=build /out .
USER node
CMD ["node", "dist/main.js"]
