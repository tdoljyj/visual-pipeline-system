# Whimview 架构

功能清单见 [features.md](features.md)。本文回答“系统怎么搭”：分几块、用什么技术、数据怎么放、钱和额度怎么算、目录怎么排。

## 1. 设计原则

1. **模块化单体起步。** 一个代码仓库、一个数据库、按业务领域分模块。模块之间只通过对方公开的服务接口和领域事件交互，不直接读写对方的表。等某块确实需要独立扩展（比如 AI 生成），再整块拆出去，不用重写。
2. **运行时只依赖两样东西：PostgreSQL 和对象存储。** 作业队列、限流、会话都放在 Postgres 里，前期不引入 Redis、消息队列等额外组件。运维和费用都压到最低。
3. **设计稿就是结构化数据，代码由它生成。** 编辑器、预览、缩略图、导出用同一个渲染器，所见即所得，导出的代码和画布上看到的一致。
4. **用户生成的内容一律在隔离域名的沙箱里运行。** 绝不在主站域名下执行用户或 AI 生成的代码。
5. **钱和额度走账本。** 每一笔额度的发放、预扣、结算、退回都记一行流水，余额由流水算出，可对账、可追溯。
6. **规则写进代码，不靠约定。** 模块依赖方向、权限判定、权益判定都由代码和 CI 强制：越界的引用编译或检查不通过。

## 2. 总体结构

```
                         ┌───────────────────────────────────────────┐
  浏览器                 │  whimview.com（主站）                      │
  ─────                  │   营销站 · 登录注册 · 控制台 · 编辑器 · 后台 │
                         └──────────────┬────────────────────────────┘
                                        │ HTTPS / SSE
  ┌─────────────────────────────────────▼─────────────────────────────┐
  │ apps/web（Next.js）                                                │
  │   页面渲染  +  /api/*（Hono，内部接口与公开 API v1 同一套）         │
  └─────────────────────────────────────┬─────────────────────────────┘
                                        │ 调用
  ┌─────────────────────────────────────▼─────────────────────────────┐
  │ packages/core：领域模块（身份 · 工作区 · 计费 · 权益 · 项目 · 设计 │
  │ · 生成 · 评审 · 协作 · 导出 · 通知 · 审计 · 后台）                 │
  └───────┬──────────────────────┬───────────────────────┬────────────┘
          │                      │ 入队                  │
  ┌───────▼───────┐     ┌────────▼────────┐     ┌────────▼─────────┐
  │ PostgreSQL    │◄────│ apps/worker     │     │ 对象存储（S3 兼容）│
  │ 业务数据·队列 │     │ AI 生成·导出·   │────►│ 素材·导出·缩略图  │
  │ ·额度账本     │     │ 缩略图·结算·邮件│     └──────────────────┘
  └───────────────┘     └────────┬────────┘
                                 │
         ┌───────────────────────┼───────────────────────────┐
         ▼                       ▼                           ▼
   模型提供方（经 AI 网关）   支付服务商（Webhook 回调）   邮件服务

  ┌────────────────────────────────┐   ┌──────────────────────────────┐
  │ apps/preview（独立域名沙箱）    │   │ apps/realtime（P3，多人协作） │
  │ whimview-usercontent.com        │   │ Yjs 文档同步 · 光标 · 在线    │
  │ 渲染设计稿、运行导出代码        │   └──────────────────────────────┘
  └────────────────────────────────┘
```

| 部署单元 | 职责 | 何时上线 |
|---|---|---|
| `apps/web` | 营销站、控制台、编辑器页面；`/api` 下的全部接口；支付 Webhook 入口 | P1 |
| `apps/worker` | 消费作业队列：AI 生成、导出打包、缩略图、额度结算、邮件、定时清理 | P1 |
| `apps/preview` | 独立域名的沙箱：渲染设计稿和导出代码，供编辑器和分享页用 iframe 嵌入 | P1 |
| `apps/realtime` | 多人实时协作（Yjs 同步、光标、在线状态） | P3 |

## 3. 技术选型

| 方面 | 选择 | 理由 | 备选 |
|---|---|---|---|
| 语言 | TypeScript（前后端统一） | 类型在前后端共享，设计稿 schema 只写一份 | — |
| 仓库 | pnpm workspaces + Turborepo | 多应用、多包共用依赖与构建缓存 | Nx |
| Web 框架 | Next.js（App Router） | 营销站要 SEO，控制台和编辑器要交互，一个框架一次部署全覆盖 | Vite SPA + 独立营销站 |
| API | Hono，挂在 Next.js 的 `/api` 下 | 内部接口和公开 API 同一套路由；zod 校验 + 自动生成 OpenAPI；以后可原样拆成独立服务 | tRPC（只适合内部） |
| 数据库 | PostgreSQL + Drizzle ORM | 关系数据、JSONB 存设计稿、事务保证额度账本一致 | Prisma |
| 作业队列 | pg-boss（基于 Postgres） | 不引入 Redis；作业与业务数据同库，可在同一事务里入队 | BullMQ + Redis（量大后再换） |
| 认证 | Better Auth（自托管） | 用户数据在自己库里，不按月活收费；自带邮箱密码、魔法链接、OAuth、两步验证、组织与邀请 | Clerk（托管，按月活收费） |
| 支付 | 自建计费模块 + 支付适配器 | 套餐、席位、额度、权益在自己库里算；支付商只负责收钱，可替换、可并存 | 完全依赖支付商的订阅系统 |
| AI | 自建模型网关 | 统一接口、多模型路由、失败切换、按调用计量；默认用 Claude 系列 | 直接在业务代码里调 SDK |
| 设计稿 | 自定义 JSON 文档模型（zod schema） | 可校验、可迁移、可生成代码；P3 时映射到 Yjs 做协作 | 直接存 HTML / 代码 |
| 实时协作 | Yjs + Hocuspocus（P3） | 成熟的 CRDT 方案，离线合并、冲突自动解决 | Liveblocks（托管） |
| 对象存储 | S3 兼容（Cloudflare R2 或阿里云 OSS） | 按地区选；接口统一 | — |
| 邮件 | Resend + React Email | 模板用 React 写，与前端组件共用样式 | 阿里云邮件推送（国内） |
| 界面 | Tailwind CSS + Radix UI 原语 | 原型的视觉可直接迁移成组件库 | — |
| 国际化 | next-intl，中文 / 英文 | — | — |
| 测试 | Vitest（单元、集成）、Playwright（端到端） | — | — |
| 监控 | Sentry（错误）、OpenTelemetry（链路）、PostHog（产品分析） | — | — |
| 部署 | Docker 镜像，各应用独立镜像 | 任何云都能跑；地区由目标市场决定（见第 13 节） | — |

## 4. 领域模块

`packages/core` 按业务领域分模块。每个模块固定由这几个文件组成：

```
<模块>/
  index.ts      对外公开的服务接口（别的模块只能 import 这个）
  service.ts    业务逻辑
  repo.ts       数据访问（只读写本模块的表）
  policy.ts     权限判定：can(操作者, 动作, 资源)
  events.ts     本模块发出的领域事件
  *.test.ts
```

| 模块 | 负责 | 主要的表 |
|---|---|---|
| `identity` | 用户、会话、第三方账号绑定、两步验证、个人资料 | users, sessions, accounts, verifications, two_factor |
| `workspace` | 工作区、成员、角色、邀请、席位分配 | workspaces, memberships, invitations, seat_requests |
| `billing` | 套餐、订阅、席位计费、支付单、发票、优惠码、Webhook 处理 | plans, prices, subscriptions, subscription_items, payments, invoices, coupons, payment_events |
| `entitlements` | 权益判定与额度账本：“这个工作区能不能做这件事、还剩多少额度” | entitlements, credit_ledger, credit_grants, usage_records |
| `projects` | 项目、文件、收藏、最近打开、回收站、模板 | projects, files, favorites, recents, templates |
| `design` | 设计稿文档、版本快照、组件、token、设计系统、素材 | documents, document_versions, components, design_systems, tokens, assets |
| `generation` | 需求、方向、候选、Agent 对话、生成作业、任务与执行者、预算 | briefs, directions, candidates, agent_threads, agent_messages, generation_jobs, tasks, executors, budgets |
| `review` | 评审、问题、结论、Owner 决定、反馈 | reviews, review_issues, verdicts, decisions, feedback |
| `collaboration` | 评论、@提及、分享链接、文件级权限 | comments, mentions, share_links, file_permissions |
| `export` | 代码导出、图片 / PDF 导出、ZIP 打包、Figma 导入 | export_jobs, import_jobs |
| `notifications` | 站内通知、邮件发送、通知偏好 | notifications, notification_prefs |
| `audit` | 审计日志（谁在什么时候对什么做了什么） | audit_events |
| `admin` | 后台操作：退款、赠送额度、封禁、功能开关、公告 | feature_flags, announcements, moderation_actions |

**依赖方向**（由 dependency-cruiser 在 CI 里检查，违反即失败）：

```
apps/*  →  packages/api  →  packages/core/<模块>/index.ts  →  packages/db · ai · payments · design-model
                              ↑
              模块之间只能 import 对方的 index.ts，不能碰对方的 repo 或表
```

跨模块的副作用用领域事件，例如：`billing` 发出“订阅已生效” → `entitlements` 发放本月额度 → `notifications` 发欢迎邮件。事件写在同一个事务里的事件表中（outbox），由 worker 投递，保证不丢、不重复处理。

## 5. 核心对象层级

```
User ─┬─ Membership（角色、席位类型）─ Workspace ─┬─ Subscription ─ 额度账本
      │                                           ├─ DesignSystem（token、组件）
      │                                           └─ Project
      │                                                └─ File（一份设计）
      │                                                     ├─ Document（当前设计稿）
      │                                                     │    └─ DocumentVersion（快照）
      │                                                     ├─ Brief（需求）
      │                                                     │    └─ Direction（方向）×N
      │                                                     │         └─ Candidate（候选）×N
      │                                                     │              └─ Review ─ Issue · Verdict
      │                                                     ├─ Decision（Owner 选定哪个候选、理由）
      │                                                     ├─ Comment · ShareLink · FilePermission
      │                                                     └─ Task ─ Executor
```

- 所有业务表都带 `workspace_id`。仓储层的查询函数强制要求传入它，漏传编译不通过，从结构上杜绝跨租户读数据。
- 主键用 UUIDv7（按时间有序，适合索引，也可放进 URL）。
- 删除一律软删除（`deleted_at`），回收站 30 天后由定时作业彻底清除。

## 6. 设计稿模型与渲染

**文档结构**（`packages/design-model`）：

```ts
Document {
  schemaVersion: number          // 升级时由迁移函数逐版转换
  tokens: TokenRef               // 引用设计系统里的 token
  pages: Page[]
}
Page { id, name, artboards: Artboard[] }
Artboard { id, name, device: 'desktop' | 'tablet' | 'mobile' | 'custom', width, height, root: Node }
Node {
  id, type: 'frame' | 'text' | 'image' | 'icon' | 'instance' | ...,
  layout?: { mode: 'flex' | 'absolute', direction, gap, padding, align, justify },
  style: { fill, stroke, radius, shadow, typography, ... },   // 值可以是 token 引用或字面量
  props?: Record<string, unknown>,                            // 组件属性
  children?: Node[]
}
```

- 样式值优先写 token 引用；写了字面量的，token 校验会标出来（对应原型的“标出非 token 值”）。
- 编辑操作表示为一组操作（op），比如“移动节点”“改属性”。撤销 / 重做、自动保存、版本差异、以后的多人协作都建立在 op 上。

**渲染**：

```
Document ──► packages/renderer ──► DOM（React 组件树）
                  │
                  ├── 编辑器：每个画板一个 iframe（沙箱域名），父页面叠一层选择框、手柄、参考线
                  ├── 预览 / 分享页：同一个渲染器
                  ├── 缩略图：worker 里用无头浏览器截图
                  └── packages/codegen ──► React + Tailwind / HTML 源码（导出）
```

画布上看到的就是 DOM，导出的代码和画布一致。代价是超大画布的性能不如 Figma 的 WebGL 方案，用两个办法补：视口外的画板只显示缩略图；缩放过程中暂停 iframe 内的重排。

## 7. AI 生成管道

```
Brief 提交
   │ 1. 预估成本 → 额度预扣（不够就拒绝，并提示加购）
   ▼
规划作业：理解需求，拆出 N 个方向的设计思路
   │
   ├──► 方向作业 ×N（并行）：生成设计稿 → 结构校验 → token 校验 → 渲染缩略图
   │         每一步进度通过 SSE 推给浏览器
   ▼
候选入库 → AI 评审员（可选）生成评审意见
   │
   ▼
按实际消耗结算额度：多扣的退回，记入账本
```

- **AI 网关**（`packages/ai`）：业务代码只调用 `ai.generate(task, input)`，不直接碰模型 SDK。网关负责选模型、超时重试、失败切换备用模型、记录 token 用量并换算成额度。默认用 Claude 系列：规划和评审用大模型，批量小改用小模型。
- **结构化输出**：模型按设计稿 schema 输出 JSON，经 zod 校验；不合格就带着错误信息让模型修，最多重试有限次。
- **Agent 对话**：对话里的每次修改都转换成 op 应用到文档，可撤销。
- **取消**：作业带取消标记，worker 在步骤之间检查；已消耗的按实际结算。
- **BYOK（P3）**：用户填了自己的密钥时，网关用其密钥调用，只记用量、不扣额度。密钥加密存储，不出现在日志里。
- **外部 Agent 接入（P3）**：MCP 服务器把“读设计稿、应用 op、发起生成、导出”暴露给 Claude Code、Cursor 等，权限和额度规则与网页端相同。

## 8. 用户与权限

**认证**：Better Auth 负责注册、登录、会话、OAuth、两步验证，数据表在我们自己的库里。会话用 HttpOnly Cookie；公开 API 用个人访问令牌。

**授权分三层**，全部在 `policy.ts` 里用代码判定，接口层统一调用，不在页面或接口里各写各的：

| 层 | 规则 |
|---|---|
| 工作区角色 | 所有者：一切，包括账单和删除工作区；管理员：成员、席位、设置；编辑者：创建和编辑文件；查看者：查看、评论 |
| 席位类型 | 编辑席位（收费）才能编辑；查看与评论席位免费。角色是“允许做什么”，席位是“付费买了什么”，两者都满足才能编辑 |
| 文件级 | 文件可单独授予 可编辑 / 可评论 / 可查看，只能在角色和席位允许的范围内放宽到具体文件 |
| 分享链接 | 匿名访问者只能查看或评论，可设密码、有效期，随时撤销 |

## 9. 会员与计费

### 9.1 套餐与权益

- 套餐、价格、权益都是**数据**（plans、prices、entitlements 表），改价格、加套餐不用改代码。
- 业务代码只问一个问题：`entitlements.check(workspaceId, 'directions.per_brief', 想要的数量)`。返回允许或不允许，以及原因，用于提示升级。
- 权益矩阵见 [features.md 第 3 节](features.md#3-会员计费与支付)。

### 9.2 订阅状态

```
trialing ──► active ──► past_due ──► (宽限期后) canceled / 降为免费
                │  ▲         │
                │  └─ 补缴成功 ┘
                └──► canceled（用户取消，到期前仍可用）
```

状态只由支付服务商的 Webhook 驱动。Webhook 先验签，再按事件 ID 去重（payment_events 表），保证同一事件处理一次；处理逻辑可重放。

### 9.3 额度账本

```
credit_ledger（只追加，不修改）
  id · workspace_id · 类型 · 数量（正为发放，负为消耗）· 关联对象 · 过期时间 · 时间
  类型：monthly_grant（月度发放）· topup（加购）· reserve（预扣）· settle（结算）
        · release（退回）· refund_clawback（退款回收）· admin_adjust（后台调整）· expire（过期）
```

- 余额 = 未过期流水之和，按工作区缓存，账本是唯一事实来源。
- 消耗顺序：先用快过期的（月度额度先于加购包）。
- 生成前**预扣**，结束后**结算**。即使 worker 崩溃，定时对账作业也会把超时未结算的预扣退回。

### 9.4 支付适配器

```ts
interface PaymentProvider {
  createCheckout(params): Promise<{ url }>          // 跳转托管收银台
  createPortalSession(customer): Promise<{ url }>   // 管理订阅、换卡、下载发票
  verifyWebhook(req): Promise<ProviderEvent>         // 验签并转成统一事件
  refund(paymentId, amount): Promise<void>
}
```

| 市场 | 推荐 | 说明 |
|---|---|---|
| 海外 | 代收方（MoR）：Paddle / Lemon Squeezy / Creem | 由它们作为卖方代收全球增值税和消费税，个人或小团队最省事。Stripe 不支持中国大陆主体开户，需要海外公司 |
| 国内 | 微信支付 + 支付宝 | 需要企业主体；订阅用“周期扣款 / 自动续费”能力，或改为预付费按月购买 |

两套可以并存：一个工作区绑定一个支付商，计费逻辑完全一样。

## 10. 安全

| 风险 | 措施 |
|---|---|
| 用户 / AI 生成的代码窃取登录态 | 预览运行在独立域名（`whimview-usercontent.com`），iframe 加 `sandbox` 属性，严格 CSP；主站 Cookie 不可能被读到 |
| 跨租户读数据 | 仓储层强制 `workspace_id`；每个接口有越权测试 |
| 刷注册、刷额度 | 注册与登录限流、邮箱验证后才发免费额度、生成接口按用户和 IP 限流 |
| 支付伪造 | 只信 Webhook（验签），不信前端回跳；按事件 ID 去重 |
| 密钥泄露 | 密钥只在服务端环境变量；BYOK 密钥加密存库；日志自动脱敏 |
| 提示词注入 | 用户输入与系统指令分隔；模型输出只作为数据经 schema 校验，从不直接当代码在主站执行 |
| 后台误操作 | 后台操作需要二次确认，全部写审计日志 |

## 11. 目录结构

```
visual-pipeline-system/
├── apps/
│   ├── web/                          Next.js：营销站 + 控制台 + 编辑器 + API 入口
│   │   ├── src/app/
│   │   │   ├── (marketing)/          首页、功能、定价、模板库、博客、更新日志、条款与隐私
│   │   │   ├── (auth)/               登录、注册、找回密码、邮箱验证、接受邀请
│   │   │   ├── (app)/[workspace]/    控制台（需登录）
│   │   │   │   ├── page.tsx          首页：我的设计、共享、收藏、最近
│   │   │   │   ├── projects/         项目与文件
│   │   │   │   ├── design-systems/   设计系统
│   │   │   │   ├── tasks/            任务队列
│   │   │   │   ├── members/          成员与邀请
│   │   │   │   ├── billing/          套餐、用量、发票
│   │   │   │   └── settings/         工作区设置
│   │   │   ├── (editor)/design/[fileId]/   编辑器（全屏）
│   │   │   ├── account/              个人设置：资料、安全、通知、设备
│   │   │   ├── share/[token]/        分享页
│   │   │   ├── admin/                运营后台（仅内部账号）
│   │   │   └── api/[[...route]]/route.ts   把 packages/api 挂到 /api
│   │   ├── src/features/             前端功能模块（页面只做组装）
│   │   │   ├── editor/
│   │   │   │   ├── canvas/           无限画布、画板、选择与变换
│   │   │   │   ├── layers/           图层面板
│   │   │   │   ├── inspector/        属性面板、token 校验
│   │   │   │   ├── agent-chat/       Agent 对话
│   │   │   │   ├── toolbar/          工具栏、快捷键
│   │   │   │   └── state/            编辑器状态、op、撤销重做
│   │   │   ├── brief/                新需求表单
│   │   │   ├── directions/           方向生成与对比
│   │   │   ├── candidates/           候选比较
│   │   │   ├── review/               评审、问题、结论、Owner 决定
│   │   │   ├── tasks/                任务与执行者
│   │   │   ├── preview/              PC / 手机预览
│   │   │   ├── export/               导出与代码视图
│   │   │   ├── comments/             评论
│   │   │   ├── share/                分享设置
│   │   │   ├── billing/              定价、结账、用量
│   │   │   ├── workspace/            成员、邀请、角色
│   │   │   ├── account/              个人设置
│   │   │   ├── notifications/        通知中心
│   │   │   └── admin/                后台
│   │   ├── src/lib/                  API 客户端、通用 hooks
│   │   └── messages/                 zh-CN.json · en.json
│   ├── worker/                       后台作业进程
│   │   └── src/jobs/                 generation · export · thumbnail · billing-settle
│   │                                 · credit-reconcile · email · cleanup · outbox
│   ├── preview/                      沙箱域名：渲染设计稿、运行导出代码
│   └── realtime/                     （P3）Hocuspocus 协作服务
├── packages/
│   ├── core/src/                     领域模块，见第 4 节
│   │   ├── identity/ · workspace/ · billing/ · entitlements/ · projects/
│   │   ├── design/ · generation/ · review/ · collaboration/ · export/
│   │   └── notifications/ · audit/ · admin/
│   ├── api/                          Hono 路由（internal/ 与 v1/），zod 校验，OpenAPI 生成
│   ├── db/                           Drizzle schema、迁移、种子数据
│   ├── auth/                         Better Auth 配置
│   ├── payments/                     支付适配器：paddle/ · wechatpay/ · alipay/ · stripe/
│   ├── ai/                           模型网关、提示词、Agent、用量计量
│   ├── design-model/                 设计稿 schema、op、版本迁移
│   ├── renderer/                     设计稿 → DOM（编辑器、预览、缩略图共用）
│   ├── codegen/                      设计稿 → React + Tailwind / HTML
│   ├── importers/                    Figma、网址、截图导入
│   ├── tokens/                       设计 token 定义与校验
│   ├── jobs/                         作业定义与队列封装（pg-boss）
│   ├── ui/                           组件库（由原型视觉迁移）
│   ├── emails/                       React Email 模板
│   ├── mcp/                          （P3）MCP 服务器
│   ├── sdk/                          （P3）公开 API 的 TypeScript SDK 与 CLI
│   ├── config/                       共享的 tsconfig、ESLint、Tailwind 预设
│   └── shared/                       通用类型、错误码、工具函数
├── e2e/                              Playwright 端到端测试（按用户旅程组织）
├── infra/
│   ├── docker/                       各应用的 Dockerfile
│   ├── compose.yaml                  本地开发：Postgres、MinIO（对象存储）、Mailpit（邮件）
│   └── deploy/                       部署配置
├── docs/
│   ├── architecture.md               本文
│   ├── features.md                   功能全谱
│   └── adr/                          架构决策记录（每个重要选择一篇）
├── prototype/index.html              原型基准，不改
├── .github/workflows/ci.yml          类型检查、lint、依赖方向检查、单元测试、端到端测试、构建
├── .env.example
├── package.json · pnpm-workspace.yaml · turbo.json
├── LICENSE
└── README.md
```

## 12. 分阶段路线

| 阶段 | 目标 | 内容 |
|---|---|---|
| P0 | 工程能跑 | 仓库骨架、CI、本地开发环境、数据库迁移、组件库从原型迁移 |
| P1 | 单人可用、能收费 | 账户、个人工作区、项目与文件、需求 → 多方向生成、画布编辑、Agent 对话、预览、导出、分享链接、免费与 Pro 套餐、额度、营销站、后台基础 |
| P2 | 团队可用 | 团队工作区、席位、邀请、评论、评审流程、任务与执行者、团队设计系统库、通知、Team 套餐 |
| P3 | 实时协作与开放 | 多人实时编辑、公开 API、MCP、CLI、Figma 导入导出、GitHub 推送、BYOK、社区作品库 |
| P4 | 企业 | SSO、SCIM、审计日志导出、数据驻留、组织层级、合同计费 |

## 13. 待定决策

这些会影响上面的选型，需要 Owner 定：

1. **目标市场先做海外、国内，还是两边一起？** 决定支付渠道、服务器地区（国内需 ICP 备案）、登录方式（微信 / 手机号）、内容审核要求、主力模型能否直接调用。
2. **域名**：主站域名和沙箱域名（沙箱必须是另一个注册域名，不能只是子域名）。
3. **定价数值**：各套餐价格、每席位每月额度、加购包价格（参考：Figma Professional 每个完整席位每月约 16 美元、含 3000 AI 额度；MagicPath Pro 第三方报价在 13–29 美元之间，官方未公开）。
