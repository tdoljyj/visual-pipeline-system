# 在仓库根目录构建：docker build -f infra/docker/worker.Dockerfile -t whimview-worker .
# 发布时先用同一个镜像跑迁移：docker run ... whimview-worker node dist/migrate.js
FROM node:24-bookworm-slim AS build
WORKDIR /repo
RUN corepack enable
COPY . .
RUN pnpm install --frozen-lockfile
RUN pnpm --filter @whimview/worker build

FROM node:24-bookworm-slim
WORKDIR /app
ENV NODE_ENV=production
# 依赖已经打进 dist，不需要 node_modules；package.json 只用来声明这是 ES 模块。
COPY --from=build /repo/apps/worker/package.json ./
COPY --from=build /repo/apps/worker/dist ./dist
USER node
CMD ["node", "dist/main.js"]
