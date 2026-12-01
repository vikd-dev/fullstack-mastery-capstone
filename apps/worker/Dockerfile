# syntax=docker/dockerfile:1
# NOT RUN ON THE AUTHOR'S MACHINE (no Docker there). Build from the repo root:
#   docker build -f apps/worker/Dockerfile -t taskflow-worker .
FROM node:24-slim AS build
ENV PNPM_HOME=/pnpm
ENV PATH=$PNPM_HOME:$PATH
RUN corepack enable
WORKDIR /repo
COPY package.json pnpm-lock.yaml pnpm-workspace.yaml ./
COPY apps/worker/package.json apps/worker/
COPY packages/contracts/package.json packages/contracts/
COPY packages/db/package.json packages/db/
RUN --mount=type=cache,id=pnpm,target=/pnpm/store \
    pnpm install --frozen-lockfile --prod --filter "@taskflow/worker..."
COPY packages/contracts packages/contracts
COPY packages/db packages/db
COPY apps/worker apps/worker

FROM node:24-slim AS runtime
ENV NODE_ENV=production
WORKDIR /repo
COPY --from=build --chown=node:node /repo /repo
USER node
WORKDIR /repo/apps/worker
CMD ["node", "src/main.ts"]
