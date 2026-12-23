import type { Tokens } from "./index.ts";

const HEADER = "/* 由 tokens.json 生成，不要手改。改完 tokens.json 运行 pnpm tokens:build。 */\n";

const PLAIN_GROUPS = ["brand", "font", "space", "radius", "motion", "layout"] as const;

function declarations(prefix: string, values: Record<string, string>): string[] {
  return Object.entries(values).map(([name, value]) => `--${prefix}-${name}: ${value};`);
}

function rule(selector: string, lines: string[]): string {
  return `${selector} {\n${lines.map((l) => `  ${l}`).join("\n")}\n}\n`;
}

function media(query: string, body: string): string {
  return `@media (${query}) {\n${body.trimEnd().replace(/^/gm, "  ")}\n}\n`;
}

/** CSS 变量：默认浅色；data-theme 可以指定，也可以用在页面的某一块上；没指定时跟随系统。 */
export function renderTokensCss(tokens: Tokens): string {
  const light = [...declarations("c", tokens.color.light), "color-scheme: light;"];
  const dark = [...declarations("c", tokens.color.dark), "color-scheme: dark;"];
  return [
    HEADER,
    rule(
      ":root",
      PLAIN_GROUPS.flatMap((group) => declarations(group, tokens[group])),
    ),
    rule(':root,\n[data-theme="light"]', light),
    rule('[data-theme="dark"]', dark),
    media("prefers-color-scheme: dark", rule(":root:not([data-theme])", dark)),
    media(
      "prefers-reduced-motion: reduce",
      rule(":root", declarations("motion", tokens.reducedMotion)),
    ),
  ].join("\n");
}

/**
 * Tailwind 主题：清空自带的颜色、字号、字重和圆角，只留设计 token，写不出 token 之外的值。
 * reference 表示只供生成工具类用，不再输出一遍变量（同名变量会引用到自己）。
 */
export function renderThemeCss(tokens: Tokens): string {
  const pick = (prefix: string) =>
    Object.keys(tokens.font)
      .filter((name) => name.startsWith(`${prefix}-`))
      .map((name) => name.slice(prefix.length + 1));

  const lines = [
    "--color-*: initial;",
    "--color-transparent: transparent;",
    "--color-current: currentColor;",
    ...Object.keys(tokens.color.light).map((n) => `--color-${n}: var(--c-${n});`),
    "--font-*: initial;",
    "--font-sans: var(--font-sans);",
    "--font-mono: var(--font-mono);",
    "--text-*: initial;",
    ...pick("size").map((n) => `--text-${n}: var(--font-size-${n});`),
    "--font-weight-*: initial;",
    ...pick("weight").map((n) => `--font-weight-${n}: var(--font-weight-${n});`),
    "--leading-*: initial;",
    ...pick("lineheight").map((n) => `--leading-${n}: var(--font-lineheight-${n});`),
    "--radius-*: initial;",
    ...Object.keys(tokens.radius).map((n) => `--radius-${n}: var(--radius-${n});`),
    `--spacing: ${tokens.space["1"]};`,
    "--container-*: initial;",
    "--container-content: var(--layout-content-max);",
    "--container-read: var(--layout-read-max);",
    "--container-work: var(--layout-work-max);",
    "--breakpoint-*: initial;",
    "--breakpoint-desk: 821px;",
  ];
  return `${HEADER}\n${rule("@theme inline reference", lines)}`;
}
