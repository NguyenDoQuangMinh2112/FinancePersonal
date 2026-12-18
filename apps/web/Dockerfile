# syntax=docker/dockerfile:1

FROM node:22-alpine AS build
RUN npm install -g pnpm@10.34.10
WORKDIR /app
COPY package.json pnpm-lock.yaml pnpm-workspace.yaml tsconfig.base.json ./
COPY apps/api/package.json apps/api/package.json
COPY apps/web/package.json apps/web/package.json
COPY packages/contracts/package.json packages/contracts/package.json
RUN pnpm install --frozen-lockfile --filter @coupleos/web...
COPY packages/contracts packages/contracts
COPY apps/web apps/web
RUN pnpm --filter @coupleos/contracts build && pnpm --filter @coupleos/web build

FROM nginx:1.27-alpine AS runtime
COPY apps/web/nginx.conf /etc/nginx/conf.d/default.conf
COPY --from=build /app/apps/web/dist /usr/share/nginx/html
EXPOSE 80
