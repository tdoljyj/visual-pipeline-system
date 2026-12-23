import { existsSync, readFileSync } from "node:fs";
import path from "node:path";
import { parseEnv } from "node:util";
import { cloudflare } from "@cloudflare/vite-plugin";
import vinext from "vinext";
import { defineConfig } from "vite";

/** 仓库根目录的 .env 只给本机开发用，不进构建产物。 */
function localVars() {
  const file = path.resolve(import.meta.dirname, "../../.env");
  const values = existsSync(file) ? parseEnv(readFileSync(file, "utf8")) : {};
  return Object.fromEntries(
    Object.entries(values).map(([name, value]) => [name, process.env[name] ?? value ?? ""]),
  );
}

export default defineConfig(({ command }) => ({
  server: { port: 3000, strictPort: true },
  plugins: [
    vinext(),
    cloudflare({
      viteEnvironment: { name: "rsc", childEnvironments: ["ssr"] },
      inspectorPort: false,
      // 数据都在 Postgres 里，本机没有要留的 Workers 状态。
      persistState: false,
      ...(command === "serve" && { config: { vars: localVars() } }),
    }),
  ],
}));
