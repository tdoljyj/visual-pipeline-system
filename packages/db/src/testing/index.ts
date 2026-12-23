import { randomUUID } from "node:crypto";
import { Client } from "pg";
import { inject } from "vitest";
import { createDatabase, type DatabaseHandle } from "../client.ts";
import { migrateDatabase } from "../migrate.ts";
import "./global-setup.ts";

export interface TestDatabase extends DatabaseHandle {
  url: string;
}

async function admin(statement: string): Promise<void> {
  const client = new Client({ connectionString: inject("postgresUrl") });
  await client.connect();
  try {
    await client.query(statement);
  } finally {
    await client.end();
  }
}

/** 每个测试文件一个独立的库，跑完整迁移，互不影响。 */
export async function createTestDatabase(options = { migrate: true }): Promise<TestDatabase> {
  const name = `test_${randomUUID().replaceAll("-", "")}`;
  await admin(`create database ${name}`);
  const target = new URL(inject("postgresUrl"));
  target.pathname = `/${name}`;
  const url = target.href;
  if (options.migrate) await migrateDatabase(url);
  const handle = createDatabase(url);
  return {
    ...handle,
    url,
    close: async () => {
      await handle.close();
      await admin(`drop database ${name} with (force)`);
    },
  };
}
