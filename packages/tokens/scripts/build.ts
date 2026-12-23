import { mkdir, writeFile } from "node:fs/promises";
import { renderThemeCss, renderTokensCss } from "../src/css.ts";
import { tokens } from "../src/index.ts";

const out = new URL("../src/generated/", import.meta.url);
await mkdir(out, { recursive: true });
await writeFile(new URL("tokens.css", out), renderTokensCss(tokens));
await writeFile(new URL("theme.css", out), renderThemeCss(tokens));
