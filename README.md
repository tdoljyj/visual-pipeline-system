# Visual Pipeline System

产品名：**Whimview**

AI 协同的视觉设计管道：从一句需求出发，由多个 Agent 并行生成设计方向，在画布上编辑、对比候选、评审，最后由人拍板并产出代码。

同类参考：Figma、Open Design、MagicPath。本项目的侧重点是 **多方向发散 → 候选对比 → 评审决策** 这条完整管道。

## 当前状态

工程骨架（P0）已搭好：网站、后台 worker、数据库迁移、首批界面组件和自动检查都能跑。P1 已做完账号登录、账号设置和文件管理：邮箱加密码注册、登录、找回密码、邮箱验证码登录，改密码、改邮箱、改昵称和职业、绑定和解绑第三方账号；个人工作区里项目和文件的新建、改名、复制、移动、收藏、搜索、归档，回收站 30 天内可恢复；Google 和 GitHub 填好凭据即可启用。画布编辑器做完第一步：平移缩放、画板、基本元素、选中移动和改尺寸、图层和属性面板、撤销重做、自动保存。之后又补上了框选、对齐吸附、自动布局和版本历史（自动留版本、起名、查看、退回）。编辑器里的小地图、两个版本的对比还没做；上传头像要等接入对象存储。AI 出设计先做了一种方式：在自己的 Agent 里连接 Whimview（见下）；网页内直接生成还没做。

产品功能的样子看原型：`prototype/index.html` 是一个可点击的单文件原型（2026-10-21 版，原名 BeamingFace Design），双击即可在浏览器打开，无需安装。原型里的示例项目（BeamingFace、BeamingFace Web 等）是演示数据。

> 该文件是打包后的产物（React，已压缩），仅作为功能基准；开发在源码工程（`apps/`、`packages/`）中进行。

## 本地开发

需要 Node.js 24 以上和 pnpm（`corepack enable` 即可，版本由仓库指定）。不需要 Docker。

```
pnpm install
cp .env.example .env
```

开一个终端启动数据库，首次会自动建库并跑迁移，保持开着：

```
pnpm db:start
```

再开一个终端启动收信工具，网站发的邮件（比如注册验证码）会显示在这里，不会真的寄出：

```
pnpm mail:start
```

另开一个终端启动网站和 worker：

```
pnpm dev
```

打开 http://localhost:3000 ，组件页在 http://localhost:3000/ui 。

| 命令 | 作用 |
|---|---|
| `pnpm check` | 格式、lint、依赖方向、类型、单元测试，提交前跑一遍 |
| `pnpm e2e` | 构建网站并跑端到端测试，自带临时数据库和收信服务；用本机的 Chrome |
| `pnpm build` | 构建网站和 worker |
| `pnpm db:generate` | 改了表结构后生成迁移文件 |
| `pnpm db:migrate` | 对 `.env` 里的数据库跑迁移 |
| `pnpm tokens:build` | 改了设计 token 后重新生成样式 |

单元测试会自己起临时数据库，不用先 `pnpm db:start`。

## 在 Agent 里连接

在 Claude Code、Codex 等支持 MCP 的 Agent 里连上 Whimview，直接说想要什么设计，做好的设计会出现在画布上，不用填模型密钥。本地开发时的连接地址是 `http://localhost:3000/mcp`。

- Claude Code：运行 `claude mcp add --transport http --scope user whimview http://localhost:3000/mcp`，再在 Claude Code 里输入 `/mcp`，选 whimview，在浏览器登录并同意。
- Codex：运行 `codex mcp add whimview --url http://localhost:3000/mcp`，没有自动打开浏览器就再运行 `codex mcp login whimview`。

登录后在“账号设置 → 连接 Agent”可以看到这些命令，也可以断开已连接的 Agent。

## 原型已覆盖的功能

**设计管道**
- 新需求：需求描述、目标与范围、验收、预算上限
- 生成方向：为一个需求生成多个设计方向，可单独重新生成
- 画布：元素与组件、属性面板、token 校验（标出非 token 值）、撤销、键盘快捷键
- Agent 对话：在画布旁与 Agent 交互修改
- 预览：PC / 手机 390 尺寸对照、在新窗口打开、预览过期与重新生成
- 只读代码视图、导出、分享

**候选与评审**
- 候选比较与预览、与前任版本对照
- 评审：问题按严重度（阻断 / 非阻断）记录，作者修复、评审者关闭分开记
- 评审结论：推荐 / 要求修改 / 拒绝 / 请求重新评审
- Owner 决定、反馈列表、已知问题、测试覆盖

**任务与执行**
- 任务队列、受阻与依赖、风险与决定
- 执行者分配与重新分配、执行详情与步骤、请求停止、资格过期处理

## 文档

- [功能全谱](docs/features.md)：账户、团队、会员计费、生成管道、画布、评审、导出、协作、开放平台、后台、安全合规等全部功能，标明原型已有哪些、分在哪个阶段
- [架构](docs/architecture.md)：模块划分、技术选型、数据模型、AI 生成管道、权限、计费与额度账本、安全、目录结构、分阶段路线
- [决策记录](docs/adr/README.md)：重要技术选择的理由和代价

## 路线图

- [x] 确定产品名：Whimview（原型标题与字标已换，字标暂为文字占位）
- [x] 许可证：BSL 1.1
- [x] 功能全谱与架构设计
- [x] P0：工程骨架、CI、本地开发环境、组件库从原型迁移
- [ ] P1：单人可用、能收费
- [ ] P2：团队协作
- [ ] P3：实时协作与开放平台
- [ ] P4：企业级
- [ ] Whimview 的标志与图标（原型标签页图标仍是旧的笑脸）

## 目录

```
apps/
  web/         网站（Next.js），API 挂在 /api
  worker/      后台任务：投递事件、定时作业
packages/
  api/         HTTP 接口（Hono）
  auth/        登录（Better Auth 配置）
  core/        业务模块，每个模块只通过自己的 index.ts 对外
  db/          表结构、迁移、本地与测试用的 Postgres
  emails/      邮件模板、发送、本机收信工具
  jobs/        作业队列（pg-boss）
  shared/      通用类型与错误码
  tokens/      设计 token
  ui/          组件库
e2e/           端到端测试（Playwright）
infra/         Dockerfile 与本地 compose
docs/          功能全谱、架构、决策记录（adr/）
prototype/     可点击单文件原型（基准，不改）
.githooks/     推送前的密钥扫描
```

后续阶段还会加哪些包，见 [架构第 11 节](docs/architecture.md#11-目录结构)。

## 推送前的密钥扫描

推送前会用 [gitleaks](https://github.com/gitleaks/gitleaks) 扫描将要推上去的提交。发现疑似密钥、找不到 gitleaks 或扫描没完成，都会停止推送。每个克隆启用一次：

```
git config core.hooksPath .githooks
```

gitleaks 不在 PATH 里时，再指定它的位置：

```
git config whimview.gitleaks <gitleaks 程序路径>
```

密钥一旦提交过，后面再删也会被拦，因为历史里还有。先作废那个密钥，再处理提交历史。

## 许可证

本项目采用 [Business Source License 1.1](LICENSE)，源码可见，不属于 OSI 定义的开源软件。

- 可以：阅读、修改、再分发；用于非生产用途；在生产环境中使用，包括组织内部自用。
- 不可以：把它以托管或嵌入的方式，做成与本项目功能大量重叠的产品提供给第三方，收费或免费都不行。
- 每个版本发布满 4 年后，自动改为 Apache License 2.0。

需要其他授权方式，请提 issue 联系。
