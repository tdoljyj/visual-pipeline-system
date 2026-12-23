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
| AI | 自建模型网关，多提供方 | 用户自由选择模型、自由接入自己的密钥；统一接口、失败切换、按调用计量 | 直接在业务代码里调 SDK |
| 设计稿 | 自定义 JSON 文档模型（zod schema） | 可校验、可迁移、可生成代码；P3 时映射到 Yjs 做协作 | 直接存 HTML / 代码 |
| 实时协作 | Yjs + Hocuspocus（P3） | 成熟的 CRDT 方案，离线合并、冲突自动解决 | Liveblocks（托管） |
| 对象存储 | Cloudflare R2（S3 兼容） | 无出网流量费，自带全球 CDN；代码只用 S3 接口，可换 | AWS S3 |
| 邮件 | Resend（走标准 SMTP）+ 自写的小模板 | 邮件只有几行字，用不上模板框架；走 SMTP，换服务商只改配置，本机用收信工具代替 | 阿里云邮件推送（国内） |
| 界面 | Tailwind CSS + Radix UI 原语 | 原型的视觉可直接迁移成组件库 | — |
| 国际化 | next-intl，中文 / 英文 | — | — |
| 测试 | Vitest（单元、集成）、Playwright（端到端） | — | — |
| 监控 | Sentry（错误）、OpenTelemetry（链路）、PostHog（产品分析） | — | — |
| 部署 | Docker 镜像，各应用独立镜像；服务器放海外，不放中国大陆 | 任何云都能跑；机房优先选离中国近的海外区域（香港、新加坡、东京），兼顾两边用户的访问速度；不在大陆，所以不需要 ICP 备案 | — |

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

**文档结构**（`packages/design-model`，准确定义以 `schema.ts` 为准）：

```ts
Document { schemaVersion, pages: Page[] }          // 版本升级时由迁移函数逐版转换
Page { id, name, artboards: Artboard[] }
Artboard { id, name, device: 'desktop' | 'tablet' | 'mobile' | 'custom', x, y, width, height, fill, children: Node[] }
Node {
  id, name, type: 'frame' | 'text' | 'button' | 'input' | 'image' | 'icon',
  x, y, width, height,                             // 相对上一层左上角
  hidden, locked, opacity, fill, stroke, strokeWidth, radius,
  ...                                              // 各类型自己的字段，如文字、图片地址
  children: Node[]                                 // 只有 frame 有
}
```

- 现在的样式值都是字面量。token 引用、阴影和组件实例等到做对应功能时再加字段。
- 每个元素都存着自己的 x、y。容器开了自动布局时，子元素的 x、y 由文档模型按方向、间距、边距和对齐算好写回去，手动改不起作用；渲染、导出和 Agent 读到的都是算好的位置。画板也能开自动布局。宽和高各有一种方式：固定、填满（上一层有自动布局时）、随内容（自己有自动布局时）；算出的宽高同样写回 width、height。
- 编辑操作表示为一组操作（op），比如“移动节点”“改属性”。撤销 / 重做建立在 op 上，以后的版本差异、多人协作也从 op 接。
- 自动保存提交整份文档，并带上改之前的编号（revision）；别处先保存过就报冲突，不覆盖。原因见 [ADR 0004](adr/0004-design-document.md)。

**渲染**：

```
Document ──► packages/renderer ──► DOM（React 组件树）
                  │
                  ├── 编辑器：画板直接渲染在页面里，上面叠一层选择框和手柄
                  ├── 预览 / 分享页：同一个渲染器（待做）
                  ├── 缩略图：worker 里用无头浏览器截图（待做）
                  └── packages/codegen ──► React + Tailwind / HTML 源码（导出，待做）
```

画布上看到的就是 DOM，导出的代码和画布一致。代价是超大画布的性能不如 Figma 的 WebGL 方案；画板多到变慢时，让视口外的画板只显示缩略图。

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

- **AI 网关**（`packages/ai`）：业务代码只调用 `ai.generate(task, input)`，不直接碰模型 SDK。网关负责按用户的选择调用模型、超时重试、失败切换、记录 token 用量并换算成额度。
- **模型由用户自由选择、自由接入**，两种来源并存：

  | 来源 | 说明 | 计费 |
  |---|---|---|
  | 平台模型 | 平台用自己的密钥接入的主流模型（Claude、GPT、Gemini、DeepSeek、通义千问等），在模型选择器里直接选 | 扣额度，按各模型实际成本换算，贵的模型每次扣得多 |
  | 自带密钥（BYOK） | 用户填自己的密钥，接任意提供方；也可填任意兼容 OpenAI 接口的地址（OpenRouter、自建网关、私有部署的模型） | 不扣额度，费用由用户直接付给模型提供方 |

- **适配器**：`packages/ai/providers/` 下每个提供方一个适配器（anthropic、openai、google 等），外加一个通用的“兼容 OpenAI 接口”适配器，覆盖大部分国内外模型。新增提供方只加一个适配器。
- **能力表**：每个模型登记能力（结构化输出、工具调用、看图、上下文长度、单价）。生成管道依赖结构化输出，能力不够的模型在选择器里标出“效果可能较差”，并在需要看图的步骤自动禁用不支持看图的模型。
- **分角色选模型**：规划、方向生成、局部修改、评审可以各选各的模型，不选就用推荐的默认组合。
- **密钥安全**：密钥加密存库（信封加密），保存后不再返回给浏览器，只显示末四位；保存时先调一次接口验证可用；不出现在日志、错误上报和作业参数里。个人密钥只给本人用，工作区密钥由管理员设置、成员共用。
- **本机模型**：服务器在海外，访问不到用户电脑上的模型（如 Ollama）。要用本机模型，P3 由 CLI 或 MCP 在用户本机做桥接。
- **结构化输出**：模型按设计稿 schema 输出 JSON，经 zod 校验；不合格就带着错误信息让模型修，最多重试有限次。
- **Agent 对话**：对话里的每次修改都转换成 op 应用到文档，可撤销。
- **取消**：作业带取消标记，worker 在步骤之间检查；已消耗的按实际结算。
- **外部 Agent 接入（已做，AI 出设计的第一种方式）**：用户在 Claude Code、Codex 等支持 MCP 的 Agent 里连接 `/mcp`，在浏览器登录 Whimview 并同意一次。之后由 Agent 自己的模型出设计，不需要在 Whimview 填模型密钥，也不耗 Whimview 的额度。工具有列文件、建文件、读设计稿、放画板、修改设计稿，权限与用户本人相同，设置里可随时断开。取舍见 [ADR 0005](adr/0005-agent-connection.md)。上面几条讲的是网页内直接生成，排在它后面。

## 8. 用户与权限

**认证**：Better Auth 负责注册、登录、会话、OAuth、两步验证，数据表在我们自己的库里。会话用 HttpOnly Cookie；公开 API 用个人访问令牌。

- **登录方式（海外区 P1）**：邮箱 + 密码、Google、GitHub、邮箱验证码。同一邮箱不管用哪种方式登录，都是同一个账号。P2 加通行密钥（Passkey）和两步验证。
- **密码**：用 Better Auth 自带的标准哈希存储，不可逆；连续输错按账号和 IP 限流；注册和改密码时拒绝已泄露过的密码。
- **注册**：填邮箱和密码后寄 6 位验证码，填对才算注册成功并登录。激活时以当时填的密码为准，别人抢先用你的邮箱注册也留不下能用的密码。邮箱已注册时页面不说破，只寄一封提醒信。
- **限流**：按 IP 每分钟登录 10 次、注册 5 次、验证码类 5 次；同一账号 15 分钟内输错 10 次密码就暂停密码登录，期间仍可用验证码登录或重设密码。计数存 Postgres，多台服务器共用。部署时，最外层代理必须用真实来源 IP 覆盖 `x-forwarded-for`，不能照搬客户端发来的值，否则限流可以被绕过。
- **泄露密码查询**：用 Have I Been Pwned，只发密码 SHA-1 的前 5 位；3 秒内查不到结果就放行，不因对方故障挡住注册。
- **登录类邮件**：由网站直接发，不经 outbox。验证码几分钟就过期，晚到的没有用，也不该落进事件表；没收到就点“重新发送”。
- **保持登录**：会话 30 天有效，使用中自动顺延，常用的人基本不用重新登录。
- **敏感操作再验证**：改邮箱、改密码、改付款方式、删除工作区、管理模型密钥前，要求最近 10 分钟内验证过身份，否则先再验一次。改密码时填的当前密码本身就是验证，不再另验；没有密码的人用邮箱验证码验证。
- **改密码**：改完其他设备全部退出，并寄信通知。用验证码或第三方注册、还没有密码的人，在同一处设置密码。
- **改邮箱**：验证码寄到新邮箱，填对才生效；原邮箱收到通知，通知里不写新邮箱。新邮箱已被别人注册时页面不说破，也不寄信。
- **绑定与解绑**：绑定和解绑 Google、GitHub 都要再验证。唯一的登录方式不能解绑，要先设置密码。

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

| 地区 | 支付渠道 | 说明 | 阶段 |
|---|---|---|---|
| 海外区 | 代收方（MoR）：Paddle / Lemon Squeezy / Creem 中选一家 | 由代收方作为卖方，代缴全球增值税和消费税，个人或小团队也能开户。Stripe 不支持中国大陆主体开户，需要海外公司 | P1 |
| 国内区 | 微信支付 + 支付宝 | 两种接法，上线前定：① 国内企业主体直接签约微信支付、支付宝；② 部分海外支付商也支持支付宝、微信支付作为付款方式，可能不需要国内主体（需核实）。订阅用“自动续费”能力，或改为预付费按月购买 | 国内区上线时 |

计费逻辑在各渠道完全一样：渠道只由会员所属地区决定，换渠道或加渠道只是加一个适配器。

### 9.5 会员所属地区

每个账户都有一个**所属地区**，决定这个会员走哪套支付、看哪套价格。第一阶段只开放海外区，但这个字段从第一天就有，以后开国内区不用改数据结构。

| 由所属地区决定的 | 海外区 | 国内区 |
|---|---|---|
| 支付渠道 | 代收方（MoR） | 微信支付、支付宝 |
| 币种与价格表 | 美元 | 人民币（价格单独定，不按汇率折算） |
| 发票 | 代收方开具的收据 / 发票 | 国内发票（视接法而定） |
| 登录方式 | 邮箱 + 密码、Google、GitHub、邮箱验证码 | 另加手机号验证码、微信 |
| 平台模型清单 | 按各模型提供方对服务地区的条款开放 | 同左，国内区上线前逐家核实 |
| 服务条款与隐私政策 | 海外版 | 国内版 |

**数据**：
- `users.region`：注册时确定。
- `workspaces.billing_region`：创建工作区时取创建者的地区；**产生过付费订阅后锁定**，只能由后台人工修改，防止为了更低价格切换地区。
- `prices` 表按地区存价格：同一个套餐在不同地区有各自的币种和价格。

**判定方式待研究**：注册时让用户选择、按 IP 判断、或者 IP 给默认值再让用户确认，都可行。代码里把判定封装在一个 `resolveRegion(请求, 用户输入)` 函数里，以后定了方案只改这一个函数。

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
│   │   │   ├── (site)/               带站点顶栏的页面，(auth)、(app)、account 都放在它下面
│   │   │   ├── (auth)/               登录、注册、找回密码、邮箱验证、接受邀请
│   │   │   ├── (app)/[workspace]/    控制台（需登录）
│   │   │   │   ├── page.tsx          首页：我的设计、共享、收藏、最近
│   │   │   │   ├── projects/         项目与文件
│   │   │   │   ├── design-systems/   设计系统
│   │   │   │   ├── tasks/            任务队列
│   │   │   │   ├── members/          成员与邀请
│   │   │   │   ├── billing/          套餐、用量、发票
│   │   │   │   └── settings/         工作区设置
│   │   │   ├── (editor)/design/[fileId]/   编辑器（全屏，不带站点顶栏）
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
│   ├── emails/                       邮件模板与 SMTP 发送；测试与本机用的收信工具
│   ├── sdk/                          （P3）公开 API 的 TypeScript SDK 与 CLI
│   ├── config/                       共享的 tsconfig、ESLint、Tailwind 预设
│   └── shared/                       通用类型、错误码、工具函数
├── e2e/                              Playwright 端到端测试（按用户旅程组织）
├── infra/
│   ├── docker/                       各应用的 Dockerfile
│   ├── compose.yaml                  本地开发：Postgres、Mailpit（可选，另有免 Docker 的 pnpm db:start、mail:start）；MinIO 随 P1 的上传加入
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
| P1 | 单人可用、能收费（海外区） | 账户（含所属地区字段）、个人工作区、项目与文件、需求 → 多方向生成、画布编辑、外部 Agent 接入（MCP）、Agent 对话、模型选择与自带密钥、预览、导出、分享链接、免费与 Pro 套餐、额度、营销站、后台基础 |
| P2 | 团队可用 | 团队工作区、席位、邀请、评论、评审流程、任务与执行者、团队设计系统库、通知、Team 套餐 |
| P3 | 实时协作与开放 | 多人实时编辑、公开 API、CLI、Figma 导入导出、GitHub 推送、本机模型桥接、社区作品库 |
| P4 | 企业 | SSO、SCIM、审计日志导出、数据驻留、组织层级、合同计费 |
| 国内区 | 国内用户可付费 | 微信支付、支付宝、人民币价格、微信和手机号登录、国内版条款、合规与内容审核、国内区模型路由。时间待定，不阻塞上面各阶段 |

## 13. 已定与待定

**已定（Owner 2026-12-15）**
- 服务器放海外，不放中国大陆。
- 同时服务国内和海外用户；支付按会员所属地区走不同渠道（见 9.5）。
- 第一阶段先做海外区。
- 模型由用户自由选择、自由接入：平台模型扣额度，自带密钥不扣额度（见第 7 节）。
- 登录：邮箱 + 密码、Google、GitHub、邮箱验证码；会话 30 天、使用中自动顺延（见第 8 节）。
- 前期不做生成内容审核。服务条款和可接受使用政策写明：平台不预先审核，内容由用户负责，禁止用途清单，收到举报或发现违规可下架内容、封禁账号。处置用后台已有的下架、封禁功能（`admin` 模块）。

**待定**
1. **所属地区怎么判定**：注册时选择、按 IP、或两者结合（见 9.5）。
2. **国内区的支付接法与上线时间**：国内企业主体直接签约，还是经海外支付商收支付宝、微信支付（见 9.4）。
3. **国内区的合规要求**：面向国内公众提供生成式 AI 服务的备案与内容审核要求，服务器在海外是否同样适用，需在国内区上线前研究。
4. **自带密钥在哪些套餐开放**：免费版也开放（吸引用户，参照 Open Design），还是只给付费版。
5. **海外区代收方选哪家**：Paddle / Lemon Squeezy / Creem，按开户审核结果和费率定。
6. **域名**：主站域名和沙箱域名（沙箱必须是另一个注册域名，不能只是子域名）。
7. **定价数值**：各套餐价格、每席位每月额度、加购包价格（参考：Figma Professional 每个完整席位每月约 16 美元、含 3000 AI 额度；MagicPath Pro 第三方报价在 13–29 美元之间，官方未公开）。
