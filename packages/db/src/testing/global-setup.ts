import { mkdtemp, rm } from "node:fs/promises";
import { createServer } from "node:net";
import { tmpdir } from "node:os";
import path from "node:path";
import type { TestProject } from "vitest/node";
import { startLocalPostgres } from "./local-postgres.ts";

declare module "vitest" {
  export interface ProvidedContext {
    postgresUrl: string;
  }
}

async function freePort(): Promise<number> {
  const server = createServer();
  await new Promise<void>((resolve) => server.listen(0, "127.0.0.1", resolve));
  const address = server.address();
  await new Promise((resolve) => server.close(resolve));
  if (!address || typeof address === "string") throw new Error("拿不到空闲端口");
  return address.port;
}

/** 有 TEST_DATABASE_URL 就用它（CI），否则起一个用完即删的临时 Postgres。 */
export default async function setup(project: TestProject) {
  const external = process.env.TEST_DATABASE_URL;
  if (external) {
    project.provide("postgresUrl", external);
    return;
  }
  const dir = await mkdtemp(path.join(tmpdir(), "whimview-test-"));
  const server = await startLocalPostgres({
    dataDir: path.join(dir, "pg"),
    port: await freePort(),
  });
  project.provide("postgresUrl", server.url);
  return async () => {
    await server.stop();
    await rm(dir, { recursive: true, force: true, maxRetries: 5 });
  };
}
