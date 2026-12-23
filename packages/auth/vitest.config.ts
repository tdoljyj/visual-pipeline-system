import { defineConfig } from "vitest/config";

export default defineConfig({
  test: { globalSetup: ["@whimview/db/testing/setup"], hookTimeout: 60_000 },
});
