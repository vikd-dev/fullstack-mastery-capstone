# syntax=docker/dockerfile:1
# NOT RUN ON THE AUTHOR'S MACHINE (no Docker there). Build from the repo root:
#   docker build -f apps/api/Dockerfile -t taskflow-api .
#
# Why we keep the workspace layout instead of "pnpm deploy":
# Node strips TypeScript types, but NOT for files inside node_modules.
# @taskflow/db and @taskflow/contracts ship .ts sources, so they must stay in
# packages/ (pnpm links them from node_modules to there), not be copied into node_modules.

# ---- build stage: install production dependencies for the API and its workspace deps ----
FROM node:24-slim AS build
ENV PNPM_HOME=/pnpm
ENV PATH=$PNPM_HOME:$PATH
RUN corepack enable
WORKDIR /repo
# Manifests first: this layer stays cached until a dependency changes.
COPY package.json pnpm-lock.yaml pnpm-workspace.yaml ./
COPY apps/api/package.json apps/api/
COPY packages/contracts/package.json packages/contracts/
COPY packages/db/package.json packages/db/
RUN --mount=type=cache,id=pnpm,target=/pnpm/store \
    pnpm install --frozen-lockfile --prod --filter "@taskflow/api..."
COPY packages/contracts packages/contracts
COPY packages/db packages/db
COPY apps/api apps/api

# ---- runtime stage: no pnpm, no compilers, non-root user ----
FROM node:24-slim AS runtime
ENV NODE_ENV=production \
    HOST=0.0.0.0 \
    PORT=3700
WORKDIR /repo
COPY --from=build --chown=node:node /repo /repo
USER node
WORKDIR /repo/apps/api
EXPOSE 3700
# Docker sends SIGTERM on stop. Node is PID 1 here and our server.ts handles SIGTERM.
HEALTHCHECK --interval=10s --timeout=3s --retries=3 \
  CMD node -e "fetch('http://127.0.0.1:3700/health/ready').then(r=>process.exit(r.ok?0:1),()=>process.exit(1))"
CMD ["node", "--import", "./src/observability/tracing.ts", "src/server.ts"]
