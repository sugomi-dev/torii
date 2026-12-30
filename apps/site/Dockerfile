# Built from the root of the repository, where the lockfile is: docker build -f apps/site/Dockerfile .
FROM node:24-alpine AS docs
WORKDIR /torii
RUN corepack enable
COPY package.json pnpm-lock.yaml pnpm-workspace.yaml tsconfig.base.json ./
COPY apps/site/package.json apps/site/
RUN pnpm install --frozen-lockfile --filter @torii/site
COPY apps/site apps/site
RUN pnpm --filter @torii/site build

FROM caddy:2-alpine
COPY apps/site/Caddyfile /etc/caddy/Caddyfile
COPY apps/site/public /srv
COPY --from=docs /torii/apps/site/docs/.vitepress/dist /srv/docs
