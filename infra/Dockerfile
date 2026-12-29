FROM node:24-slim AS source
WORKDIR /app
RUN npm install -g pnpm@12.28.0
COPY package.json pnpm-lock.yaml pnpm-workspace.yaml ./
COPY apps/web/package.json apps/web/
COPY apps/server/package.json apps/server/
COPY apps/runner/package.json apps/runner/
COPY packages/shared/package.json packages/shared/

FROM source AS web-deps
RUN pnpm install --frozen-lockfile

FROM web-deps AS web
COPY . .
RUN pnpm build

# Node runs the TypeScript as it is, so the server and the runner have no build step.
FROM source AS server-deps
RUN pnpm install --frozen-lockfile --prod --filter @torii/server...

FROM source AS runner-deps
RUN pnpm install --frozen-lockfile --prod --filter @torii/runner...

FROM node:24-slim AS server
RUN apt-get update && apt-get install -y --no-install-recommends git ca-certificates && rm -rf /var/lib/apt/lists/* \
  && install -d -o node -g node /workspaces
WORKDIR /app
COPY --from=server-deps /app ./
COPY packages/shared/src packages/shared/src
COPY apps/server/src apps/server/src
COPY apps/server/migrations apps/server/migrations
COPY --from=web /app/apps/web/dist apps/web/dist
USER node
ENV NODE_ENV=production WORKSPACES_DIR=/workspaces
CMD ["node", "apps/server/src/main.ts"]

FROM node:24-slim AS runner
# /workspaces belongs to the server's user here too: Docker gives an empty volume the owner it has in the first image that mounts it.
# ripgrep and bubblewrap are for Codex: how it searches, and its sandbox.
RUN apt-get update && apt-get install -y --no-install-recommends git ca-certificates ripgrep bubblewrap && rm -rf /var/lib/apt/lists/* \
  && npm install -g @anthropic-ai/claude-code@2.1.358 @openai/codex@0.179.0 \
  && install -d /accounts && install -d -o node -g node /workspaces
WORKDIR /app
COPY --from=runner-deps /app ./
COPY packages/shared/src packages/shared/src
COPY apps/runner/src apps/runner/src
# As root, to run what is of each account as another Linux user. The compose files take away what it doesn't need for that.
# The two folders are for `claude auth login` in this container, which is the sign-in of the owner.
ENV NODE_ENV=production WORKSPACES_DIR=/workspaces RUNNER_HOST=0.0.0.0 \
  ACCOUNTS_DIR=/accounts CLAUDE_CONFIG_DIR=/accounts/owner/.claude CODEX_HOME=/accounts/owner/.codex DISABLE_AUTOUPDATER=1
CMD ["node", "apps/runner/src/main.ts"]
