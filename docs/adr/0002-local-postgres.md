# 0002 本地开发和测试用真实 Postgres，不依赖 Docker

日期：2026-12-23　状态：采用（CI 镜像任务已由 [0006](0006-cloudflare-supabase.md) 取代）

## 背景

数据层用到 Postgres 自己的能力（部分索引、`skip locked`、咨询锁、pg-boss），用内存数据库或 SQLite 代替，测不出真实问题。要求每个人先装好并启动 Docker，又会拖慢上手和跑测试。

## 决定

- Postgres 程序随依赖安装（`embedded-postgres` 的平台包）。`pnpm db:start` 起本地库；测试自动起一个临时库，用完即删。
- 每个测试文件一个独立的库，跑完整迁移。
- 习惯用 Docker 的人可以用 `infra/compose.yaml`，端口和账号相同。
- CI 里单元测试用自带的 Postgres，镜像任务用官方 `postgres:18` 镜像，两种都验证。

## 代价

- `embedded-postgres` 目前只有 beta 版本号。只用于开发和测试，生产不用它。
- Windows 起不了路径超过 260 字符的程序，仓库放得太深时会先把程序复制到系统临时目录。
