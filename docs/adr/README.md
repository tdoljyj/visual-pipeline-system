# 架构决策记录

每个重要选择一篇：为什么这么选、代价是什么、什么情况下重新考虑。决定变了就新写一篇并注明取代哪篇，不改旧文。

- [0001 内部包直接用 TypeScript 源码](0001-source-packages.md)
- [0002 本地开发和测试用真实 Postgres，不依赖 Docker](0002-local-postgres.md)
- [0003 领域事件走事务性发件箱](0003-transactional-outbox.md)
- [0004 设计稿整份保存，画布直接渲染](0004-design-document.md)
- [0005 AI 出设计先走用户自己的 Agent](0005-agent-connection.md)
- [0006 部署到 Cloudflare Workers，数据库用 Supabase](0006-cloudflare-supabase.md)
