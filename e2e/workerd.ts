import { createHash } from "node:crypto";
import { readdir, readFile } from "node:fs/promises";
import path from "node:path";
import { convertV4MiniflareOptions, Miniflare, Response, type Request } from "miniflare";
import { z } from "zod";
import { LEAKED_PASSWORD } from "./leaked-password.ts";

const Config = z.object({
  name: z.string(),
  main: z.string(),
  compatibility_date: z.string(),
  compatibility_flags: z.array(z.string()),
  assets: z.object({ binding: z.string(), directory: z.string() }),
});

/** 在本机的 Workers 运行环境里跑构建好的网站，跟线上用同一份产物。 */
export async function startWebsite(options: {
  web: string;
  port: number;
  env: Record<string, string>;
}): Promise<Miniflare> {
  const root = path.join(options.web, "dist/server");
  const config = Config.parse(
    JSON.parse(await readFile(path.join(root, "wrangler.json"), "utf8")) as unknown,
  );
  const main = path.join(root, config.main);
  const files = (await readdir(root, { recursive: true }))
    .filter((file) => file.endsWith(".js"))
    .map((file) => path.join(root, file))
    .filter((file) => file !== main);
  const website = new Miniflare(
    convertV4MiniflareOptions({
      host: "127.0.0.1",
      port: options.port,
      name: config.name,
      modulesRoot: root,
      // 第一个是入口。
      modules: [main, ...files].map((file) => ({ type: "ESModule" as const, path: file })),
      compatibilityDate: config.compatibility_date,
      compatibilityFlags: config.compatibility_flags,
      bindings: options.env,
      assets: {
        directory: path.resolve(root, config.assets.directory),
        binding: config.assets.binding,
        routerConfig: { has_user_worker: true },
      },
      outboundService: offline,
    }),
  );
  await website.ready;
  return website;
}

/** 在同一种环境里触发一次每日清理，返回平台记下的结果。 */
export async function runDailyCleanup(worker: string, databaseUrl: string): Promise<string> {
  const entry = path.join(worker, "dist/worker.js");
  const cleanup = new Miniflare(
    convertV4MiniflareOptions({
      name: "whimview-worker",
      modulesRoot: path.dirname(entry),
      modules: [{ type: "ESModule", path: entry }],
      compatibilityDate: "2026-12-10",
      compatibilityFlags: ["nodejs_compat"],
      bindings: { DATABASE_URL: databaseUrl, LOG_LEVEL: "warn" },
    }),
  );
  try {
    const target = await cleanup.getWorker();
    const { outcome } = await target.scheduled({ cron: "15 3 * * *" });
    return outcome;
  } finally {
    await cleanup.dispose();
  }
}

const leaked = createHash("sha1").update(LEAKED_PASSWORD).digest("hex").toUpperCase();

/** 测试不连外网，否则对方慢一点用例就时好时坏。 */
function offline(request: Request): Response {
  const url = new URL(request.url);
  if (url.hostname === "api.pwnedpasswords.com") {
    const found = url.pathname === `/range/${leaked.slice(0, 5)}`;
    return new Response(found ? `${leaked.slice(5)}:1` : "");
  }
  return new Response(`端到端测试不连外网：${url.host}`, { status: 502 });
}
