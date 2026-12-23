import next from "@next/eslint-plugin-next";
import prettier from "eslint-config-prettier";
import reactHooks from "eslint-plugin-react-hooks";
import { defineConfig, globalIgnores } from "eslint/config";
import tseslint from "typescript-eslint";

export default defineConfig(
  globalIgnores([
    "**/dist/",
    "**/.next/",
    "**/.vinext/",
    "**/.wrangler/",
    "**/next-env.d.ts",
    "**/generated/",
    "**/playwright-report/",
    "**/test-results/",
    ".data/",
    "prototype/",
  ]),
  {
    files: ["**/*.{ts,tsx}"],
    extends: [tseslint.configs.recommendedTypeChecked],
    languageOptions: { parserOptions: { projectService: true } },
    rules: {
      "@typescript-eslint/switch-exhaustiveness-check": "error",
      "no-console": "error",
      // 接口要求返回 Promise 时，同步实现写 async 最清楚。
      "@typescript-eslint/require-await": "off",
    },
  },
  {
    files: ["packages/{renderer,ui}/**/*.tsx", "apps/web/**/*.tsx"],
    extends: [reactHooks.configs.flat["recommended-latest"]],
  },
  {
    files: ["apps/web/**/*.{ts,tsx}"],
    extends: [next.configs["core-web-vitals"]],
    settings: { next: { rootDir: "apps/web" } },
  },
  {
    // 命令行脚本就是要往终端打字。
    files: ["**/scripts/**"],
    rules: { "no-console": "off" },
  },
  prettier,
);
