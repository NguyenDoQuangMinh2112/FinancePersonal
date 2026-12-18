# syntax=docker/dockerfile:1

FROM node:22-alpine AS base
RUN apk add --no-cache openssl && npm install -g pnpm@10.34.10
WORKDIR /app

FROM base AS build
COPY package.json pnpm-lock.yaml pnpm-workspace.yaml tsconfig.base.json ./
COPY apps/api/package.json apps/api/package.json
COPY apps/web/package.json apps/web/package.json
COPY packages/contracts/package.json packages/contracts/package.json
RUN pnpm install --frozen-lockfile --filter @coupleos/api...
COPY packages/contracts packages/contracts
COPY apps/api apps/api
RUN pnpm --filter @coupleos/contracts build \
  && pnpm --filter @coupleos/api db:generate \
  && pnpm --filter @coupleos/api build

FROM base AS runtime
ENV NODE_ENV=production
COPY package.json pnpm-lock.yaml pnpm-workspace.yaml ./
COPY apps/api/package.json apps/api/package.json
COPY apps/web/package.json apps/web/package.json
COPY packages/contracts/package.json packages/contracts/package.json
RUN pnpm install --frozen-lockfile --prod --filter @coupleos/api...
COPY --from=build /app/packages/contracts/dist packages/contracts/dist
COPY --from=build /app/apps/api/dist apps/api/dist
COPY apps/api/prisma apps/api/prisma
RUN pnpm --filter @coupleos/api db:generate \
  && mkdir -p /app/uploads \
  && chown -R node:node /app/uploads
USER node
EXPOSE 3000
CMD ["sh", "-c", "pnpm --filter @coupleos/api exec prisma migrate deploy && node apps/api/dist/main.js"]
