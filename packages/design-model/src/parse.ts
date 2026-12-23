import { apply } from "./ops.ts";
import { type DesignDocument, documentSchema, SCHEMA_VERSION } from "./schema.ts";

const DEPTH_MAX = 50;
const ITEMS_MAX = 20_000;

/** 第 1、2 版只差自动布局的字段，校验时会补默认值，这里换掉版本号就行。 */
const upgrade = (input: unknown): unknown =>
  typeof input === "object" &&
  input !== null &&
  "schemaVersion" in input &&
  (input.schemaVersion === 1 || input.schemaVersion === 2)
    ? { ...input, schemaVersion: SCHEMA_VERSION }
    : input;

export class InvalidDocument extends Error {}

/** 校验外来的设计稿：没定义的字段丢掉，不合规的抛 InvalidDocument，旧版本升到最新。 */
export function parseDocument(input: unknown): DesignDocument {
  // 先不用递归量一遍层数和数量，免得恶意数据把后面的递归撑爆。
  let level = [input];
  let items = 0;
  for (let depth = 0; level.length > 0; depth++) {
    // 每层容器在数据里占两级：对象和它的 children。
    if (depth > DEPTH_MAX * 2) throw new InvalidDocument("Nested too deeply");
    const next: unknown[] = [];
    for (const value of level) {
      if (typeof value !== "object" || value === null) continue;
      if (!Array.isArray(value)) items++;
      for (const child of Object.values(value) as unknown[]) {
        if (typeof child === "object" && child !== null) next.push(child);
      }
    }
    if (items > ITEMS_MAX) throw new InvalidDocument("Too many layers");
    level = next;
  }

  const result = documentSchema.safeParse(upgrade(input));
  if (!result.success) {
    // 多报几处，让写设计的 Agent 一次改完。
    const problems = result.error.issues.slice(0, 5);
    throw new InvalidDocument(problems.map((i) => `${i.path.join(".")}: ${i.message}`).join("; "));
  }
  const seen = new Set<string>();
  const claim = (item: { id: string; children?: { id: string }[] }) => {
    if (seen.has(item.id)) throw new InvalidDocument(`Duplicate id ${item.id}`);
    seen.add(item.id);
    item.children?.forEach(claim);
  };
  for (const page of result.data.pages) {
    claim(page);
    page.artboards.forEach(claim);
  }
  // 外来的位置可能没按自动布局排好。
  return apply(result.data, []).doc;
}
