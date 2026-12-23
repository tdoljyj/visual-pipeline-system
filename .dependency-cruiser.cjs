/**
 * 依赖方向（docs/architecture.md）：
 *   apps → packages/api → packages/core/<模块>/index.ts → packages/db → packages/shared
 * 模块之间只能走对方的 index.ts，数据表只有所属模块能碰。
 */

/** 每个包允许依赖的其他包；没写的一律不许。新增包要在这里登记。 */
const allowed = {
  "packages/shared": [],
  "packages/tokens": [],
  "packages/design-model": [],
  "packages/renderer": ["packages/design-model"],
  "packages/ui": ["packages/tokens"],
  "packages/db": ["packages/shared"],
  "packages/core": ["packages/db", "packages/design-model", "packages/shared"],
  "packages/jobs": ["packages/db", "packages/shared"],
  "packages/auth": ["packages/core", "packages/db", "packages/shared"],
  "packages/emails": [],
  "packages/api": ["packages/core", "packages/design-model", "packages/shared"],
  "apps/web": [
    "packages/api",
    "packages/auth",
    "packages/db",
    "packages/design-model",
    "packages/emails",
    "packages/renderer",
    "packages/tokens",
    "packages/ui",
  ],
  "apps/worker": ["packages/core", "packages/db", "packages/jobs", "packages/shared"],
};

const TEST = "\\.test\\.tsx?$";

/** @type {import("dependency-cruiser").IConfiguration} */
module.exports = {
  forbidden: [
    {
      name: "不能循环依赖",
      severity: "error",
      from: {},
      to: { circular: true },
    },
    {
      name: "引用的文件或包必须找得到",
      severity: "error",
      from: {},
      to: { couldNotResolve: true },
    },
    {
      name: "用到的包必须写进自己的 package.json",
      severity: "error",
      from: {},
      to: { dependencyTypes: ["npm-no-pkg", "npm-unknown"] },
    },
    {
      name: "新包要先登记允许的依赖",
      severity: "error",
      from: { path: "^(apps|packages)/", pathNot: `^(${Object.keys(allowed).join("|")})/` },
      to: {},
    },
    ...Object.entries(allowed).map(([from, to]) => ({
      name: `${from} 只能依赖：${to.join("、") || "无"}`,
      severity: "error",
      from: { path: `^${from}/`, pathNot: TEST },
      to: { path: "^(apps|packages)/", pathNot: `^(${[from, ...to].join("|")})/` },
    })),
    {
      name: "模块之间只能引用对方的 index.ts",
      severity: "error",
      from: { path: "^packages/core/src/([^/]+)/", pathNot: TEST },
      to: { path: "^packages/core/src/", pathNot: ["^packages/core/src/$1/", "/index\\.ts$"] },
    },
    {
      name: "模块只能碰自己的数据表",
      severity: "error",
      from: { path: "^packages/core/src/([^/]+)/", pathNot: TEST },
      to: { path: "^packages/db/src/schema/", pathNot: "^packages/db/src/schema/$1\\.ts$" },
    },
    {
      name: "数据表只有领域模块能碰",
      severity: "error",
      from: { path: "^(apps|packages)/", pathNot: ["^packages/(core|db|auth)/", TEST] },
      to: { path: "^packages/db/src/schema/" },
    },
    {
      name: "登录组件只能碰账号相关的表",
      severity: "error",
      from: { path: "^packages/auth/", pathNot: TEST },
      to: {
        path: "^packages/db/src/schema/",
        pathNot: "^packages/db/src/schema/identity\\.ts$",
      },
    },
    {
      name: "正式代码不能引用测试代码",
      severity: "error",
      from: { pathNot: [TEST, "/testing/", "/scripts/", "vitest\\.config\\.ts$"] },
      to: { path: ["/testing/", TEST] },
    },
  ],
  options: {
    doNotFollow: { path: "node_modules" },
    exclude: { path: "/(dist|\\.next|\\.turbo)/" },
    // 只引用类型也算依赖。
    tsPreCompilationDeps: true,
    enhancedResolveOptions: {
      exportsFields: ["exports"],
      conditionNames: ["import", "node", "default", "types"],
    },
  },
};
