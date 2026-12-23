import { spawn } from "node:child_process";
import { existsSync } from "node:fs";
import { cp, mkdir, readFile, rename, rm, writeFile } from "node:fs/promises";
import { createRequire } from "node:module";
import { tmpdir } from "node:os";
import path from "node:path";
import { pathToFileURL } from "node:url";

/**
 * 本地开发和测试用的真实 Postgres，不需要 Docker。
 * 程序来自 embedded-postgres 的平台包，启停只用官方的 initdb 和 pg_ctl。
 */
export interface LocalPostgres {
  url: string;
  stop(): Promise<void>;
}

const USER = "postgres";
const PASSWORD = "postgres";
const WINDOWS_MAX_PATH = 260;

async function findBinDir(): Promise<string> {
  const os = process.platform === "win32" ? "windows" : process.platform;
  const name = `@embedded-postgres/${os}-${process.arch}`;
  // 平台包是 embedded-postgres 的可选依赖，从它的位置去找。
  const wrapper = createRequire(import.meta.url).resolve("embedded-postgres");
  const entry = createRequire(wrapper).resolve(name);
  const { initdb } = (await import(pathToFileURL(entry).href)) as { initdb: string };
  const binDir = path.dirname(initdb);
  if (process.platform !== "win32" || initdb.length < WINDOWS_MAX_PATH) return binDir;

  // Windows 起不了路径超过 260 字符的程序，复制到短一点的临时目录再用。
  const native = path.dirname(binDir);
  const manifest = await readFile(path.join(native, "..", "package.json"), "utf8");
  const { version } = JSON.parse(manifest) as { version: string };
  const target = path.join(tmpdir(), "whimview-postgres", version);
  if (!existsSync(target)) {
    const partial = `${target}.${process.pid}`;
    await mkdir(path.dirname(target), { recursive: true });
    await cp(native, partial, { recursive: true });
    // 改名是一步完成的：别的进程要么看不到，要么看到完整的一份。
    await rename(partial, target).catch(async (error: unknown) => {
      await rm(partial, { recursive: true, force: true });
      if (!existsSync(target)) throw error;
    });
  }
  return path.join(target, "bin");
}

function run(file: string, args: string[]): Promise<void> {
  return new Promise((resolve, reject) => {
    // Postgres 会继承输出管道，用管道会一直等不到结束，所以不接输出。
    const child = spawn(file, args, { stdio: "ignore", windowsHide: true });
    child.once("error", reject);
    child.once("exit", (code) =>
      code === 0
        ? resolve()
        : reject(new Error(`${path.basename(file)} ${args[0] ?? ""} 失败，退出码 ${String(code)}`)),
    );
  });
}

export async function startLocalPostgres(options: {
  dataDir: string;
  port: number;
}): Promise<LocalPostgres> {
  const dataDir = path.resolve(options.dataDir);
  const binDir = await findBinDir();
  const pgCtl = path.join(binDir, "pg_ctl");
  const logFile = `${dataDir}.log`;

  if (!existsSync(path.join(dataDir, "PG_VERSION"))) {
    await mkdir(path.dirname(dataDir), { recursive: true });
    const passwordFile = `${dataDir}.pw`;
    await writeFile(passwordFile, PASSWORD, { mode: 0o600 });
    try {
      await run(path.join(binDir, "initdb"), [
        `--pgdata=${dataDir}`,
        `--username=${USER}`,
        `--pwfile=${passwordFile}`,
        "--auth=scram-sha-256",
        "--encoding=UTF8",
        "--locale=C",
      ]);
    } finally {
      await rm(passwordFile, { force: true });
    }
  }

  // 只监听本机。
  const flags = `-p ${options.port} -c listen_addresses=127.0.0.1 -c unix_socket_directories=`;
  try {
    await run(pgCtl, ["start", "-w", "-D", dataDir, "-l", logFile, "-o", flags]);
  } catch (error) {
    const log = await readFile(logFile, "utf8").catch(() => "");
    throw new Error(`本地 Postgres 没起来：\n${log.slice(-1500)}`, { cause: error });
  }

  return {
    url: `postgres://${USER}:${PASSWORD}@127.0.0.1:${options.port}/postgres`,
    stop: () => run(pgCtl, ["stop", "-w", "-m", "fast", "-D", dataDir]),
  };
}
