# 0006 部署到 Cloudflare Workers，数据库用 Supabase

日期：2026-12-23　状态：采用

取代 [0001](0001-source-packages.md) 里网站和 worker 的打包方式，[0002](0002-local-postgres.md) 里 CI 的镜像任务，以及 [0003](0003-transactional-outbox.md) 里的 pg-boss 和 2 秒轮询。三篇的其余决定不变。

## 背景

原来打算把网站和 worker 各做成 Docker 镜像，放在海外服务器上。这样要自己管服务器、升级和扩容，没人用时也照样付费。同一个 Owner 的 Whimwren 已经用 Cloudflare 加 Supabase 跑在线上，做法现成。

## 决定

- 网站和 worker 都跑在 Cloudflare Workers 上，文件存 R2。
- 数据库用 Supabase 的 Postgres，放在单独的新账号里，不和别的项目共用。只当普通 Postgres 用，不用它的登录、存储和接口，以后可以整库搬走。
- Workers 经 Hyperdrive 连数据库。跑迁移要直连，因为 Hyperdrive 不支持会话级咨询锁。
- 网站仍按 Next.js 写，用 vinext（Vite）打包。类型和 lint 仍用 Next.js 自带的工具检查。
- Workers 不许跨请求共用连接，所以每个请求各建一份数据库连接和登录实例，见 `apps/web/src/server/request-scope.ts`。响应发出后还要做的事（比如发信）必须登记给 `waitUntil`。
- 访客 IP 只认 `cf-connecting-ip`。`x-forwarded-for` 前半段由访客自己带来，不能信。
- 后台现在只有一件事：每天清理一次过期数据，由定时触发。没有事件订阅者，所以先不设队列；有第一个订阅者时再接 Cloudflare Queues，发件箱的写入方式不变。
- 端到端测试跑在本机的 Workers 运行环境（workerd）里，测的就是构建出来的那份产物。

## 代价

- vinext 比 Next.js 自己的构建新得多，升级 Next.js 前要先确认它支持。
- 每个请求都重新建连接和登录实例，多花一点时间。密码哈希很耗 CPU，免费版每次请求只有 10 毫秒，上线要用付费版；线上实际耗时还没量过。
- Supabase 免费版一周没人用会暂停，也没有自动备份，正式收用户前要升级。
- 单个 Workers 进程内存有限，网页截图、大文件打包这类活以后要另找地方跑。

访问速度不达标、账单明显高于一台服务器，或 vinext 跟不上 Next.js 时，重新考虑。
