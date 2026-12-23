import type { NextConfig } from "next";
import createNextIntlPlugin from "next-intl/plugin";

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
  poweredByHeader: false,
  // 这两项都是不让 next 命令自动往仓库里写 AGENTS.md。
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
