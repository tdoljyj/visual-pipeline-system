import { existsSync } from "node:fs";
import path from "node:path";
import type { NextConfig } from "next";
import createNextIntlPlugin from "next-intl/plugin";

const root = path.resolve(import.meta.dirname, "../..");

// Next 只读应用目录里的 .env，这里补上仓库根目录那份；已经有的环境变量不会被覆盖。
const envFile = path.join(root, ".env");
if (existsSync(envFile)) process.loadEnvFile(envFile);

const securityHeaders = [
  {
    key: "Content-Security-Policy",
    value: "frame-ancestors 'none'; base-uri 'self'; object-src 'none'",
  },
  { key: "X-Content-Type-Options", value: "nosniff" },
  { key: "Referrer-Policy", value: "strict-origin-when-cross-origin" },
  { key: "Permissions-Policy", value: "camera=(), microphone=(), geolocation=()" },
  { key: "Strict-Transport-Security", value: "max-age=31536000" },
];

const config: NextConfig = {
  // 只有打 Docker 镜像时才要独立产物；平时用 next start 跑，两者不兼容。
  ...(process.env["NEXT_OUTPUT"] === "standalone" && { output: "standalone" as const }),
  outputFileTracingRoot: root,
  turbopack: { root },
  poweredByHeader: false,
  // 这两项都是不让 next dev 自动往仓库里写 AGENTS.md。
  agentRules: false,
  experimental: { agentUpgrade: false },
  transpilePackages: [
    "@whimview/api",
    "@whimview/auth",
    "@whimview/core",
    "@whimview/db",
    "@whimview/design-model",
    "@whimview/emails",
    "@whimview/renderer",
    "@whimview/shared",
    "@whimview/tokens",
    "@whimview/ui",
  ],
  headers: async () => [{ source: "/:path*", headers: securityHeaders }],
};

export default createNextIntlPlugin("./src/i18n/request.ts")(config);
