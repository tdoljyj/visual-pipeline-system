# 0001 内部包直接用 TypeScript 源码

日期：2026-12-23　状态：采用（打包方式已由 [0006](0006-cloudflare-supabase.md) 取代）

## 背景

仓库里有网站、worker 和若干共享包。常见做法是每个包先编译成 `dist` 再被引用，改一处要等一串构建，类型和产物还可能对不上。

## 决定

- 内部包的 `exports` 直接指向 `src/*.ts`，不单独构建。
- 只有两个应用产出成品：网站由 Next.js 编译（`transpilePackages`），worker 由 esbuild 打成单个文件，连依赖一起打进去。
- 包之间能引用谁写在 `.dependency-cruiser.cjs` 里，新增包必须登记，违规则 CI 失败。

## 代价

- 内部包不能直接发布到 npm。P3 的公开 SDK 要单独加构建。
- 引用要写 `.ts` 扩展名。
- worker 打包后，靠 `import.meta.url` 找的文件位置会变，所以迁移文件由构建脚本拷到 `dist/migrations`，路径由入口传入。
