FROM node:24-alpine AS docs
WORKDIR /site
COPY package.json package-lock.json ./
RUN npm ci --no-audit --no-fund
COPY public/fonts public/fonts
COPY docs docs
RUN npm run build

FROM caddy:2-alpine
COPY Caddyfile /etc/caddy/Caddyfile
COPY public /srv
COPY --from=docs /site/docs/.vitepress/dist /srv/docs
