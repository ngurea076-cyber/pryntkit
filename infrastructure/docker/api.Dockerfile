# Production image for the NestJS API. Build from the repository root:
#   docker build -f infrastructure/docker/api.Dockerfile -t pryntkit-api .
FROM node:22-alpine AS build
RUN corepack enable
WORKDIR /repo
COPY . .
RUN pnpm install --frozen-lockfile \
 && pnpm --filter @pryntkit/api... build \
 && pnpm deploy --filter @pryntkit/api --prod --legacy /out

FROM node:22-alpine
ENV NODE_ENV=production
WORKDIR /app
COPY --from=build /out .
USER node
EXPOSE 4000
CMD ["node", "dist/main.js"]
