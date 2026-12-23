import {
  type Artboard,
  type DesignNode,
  InvalidDocument,
  NO_LAYOUT,
  type NodeType,
  parseDocument,
  SCHEMA_VERSION,
} from "@whimview/design-model";
import { AppError, newId } from "@whimview/shared";

/** 同 parseDocument 的层数上限，补默认值要递归，先挡住嵌套过深的数据。 */
const DEPTH_MAX = 50;

const base = {
  x: 0,
  y: 0,
  sizeX: "fixed",
  sizeY: "fixed",
  hidden: false,
  locked: false,
  opacity: 1,
  fill: null,
  stroke: null,
  strokeWidth: 1,
  radius: 0,
};
const typography = {
  ...base,
  text: "",
  color: "#18181b",
  fontSize: 16,
  fontWeight: 400,
  align: "left",
};

/** Agent 可以不写的字段；读出来时等于默认值的也省掉，少占对话长度。 */
export const DEFAULTS: Record<NodeType, Record<string, unknown>> = {
  frame: { ...base, ...NO_LAYOUT },
  text: typography,
  button: { ...typography, align: "center" },
  input: typography,
  image: { ...base, src: "", alt: "" },
  icon: { ...base, color: "#18181b" },
};
const REQUIRED: Record<NodeType, string[]> = {
  frame: ["width", "height"],
  text: ["width", "height"],
  button: ["width", "height"],
  input: ["width", "height"],
  image: ["width", "height"],
  icon: ["width", "height", "icon"],
};

/** 填满和随内容的尺寸会算出来，Agent 不用写；算不出时（如空容器）就用这个。 */
const UNSIZED = 100;
const autoSize = (sizing: unknown) => sizing === "fill" || sizing === "hug";

const invalid = (message: string) => new AppError("invalid_request", message);

const isType = (type: unknown): type is NodeType =>
  typeof type === "string" && Object.hasOwn(DEFAULTS, type);

/** 写错的字段名要说出来：悄悄丢掉的话，Agent 会以为已经生效。 */
export function checkFields(type: NodeType, value: object, extra: string[], path: string) {
  const known = ["name", ...REQUIRED[type], ...Object.keys(DEFAULTS[type]), ...extra];
  const unknown = Object.keys(value).filter((key) => !known.includes(key));
  if (unknown.length > 0) {
    throw invalid(
      `${path}: unknown field ${unknown.join(", ")}. A ${type} accepts: ${known.join(", ")}`,
    );
  }
}

function complete(input: unknown, path: string, depth: number): unknown {
  if (depth > DEPTH_MAX) throw invalid("Nested too deeply");
  if (typeof input !== "object" || input === null) throw invalid(`${path}: must be an object`);
  const { type, children, ...rest } = input as Record<string, unknown>;
  if (!isType(type)) {
    throw invalid(`${path}.type: must be one of ${Object.keys(DEFAULTS).join(", ")}`);
  }
  checkFields(type, rest, ["id"], path);
  if (children !== undefined && type !== "frame") {
    throw invalid(`${path}: only a frame can have children`);
  }
  return {
    id: newId<string>(),
    name: typeof rest["text"] === "string" && rest["text"] ? rest["text"].slice(0, 60) : type,
    ...DEFAULTS[type],
    ...(autoSize(rest["sizeX"]) && { width: UNSIZED }),
    ...(autoSize(rest["sizeY"]) && { height: UNSIZED }),
    ...rest,
    type,
    ...(type === "frame" && {
      children: completeAll(children ?? [], `${path}.children`, depth + 1),
    }),
  };
}

function completeAll(input: unknown, path: string, depth: number): unknown[] {
  if (!Array.isArray(input)) throw invalid(`${path}: must be an array`);
  return input.map((item, i) => complete(item, `${path}.${String(i)}`, depth));
}

/** 补全 Agent 写的元素并校验；不合规就说清楚是哪一个，让它自己改。 */
export function readNodes(input: unknown, path = "children"): DesignNode[] {
  const children = completeAll(input, path, 1);
  // 单独放进一块空画板里校验，报错的位置才和 Agent 写的对得上。
  const artboard = {
    id: "artboard",
    name: "",
    device: "custom",
    x: 0,
    y: 0,
    width: 1,
    height: 1,
    fill: "#ffffff",
    children,
  };
  try {
    const document = parseDocument({
      schemaVersion: SCHEMA_VERSION,
      pages: [{ id: "page", name: "", artboards: [artboard] }],
    });
    return document.pages[0]?.artboards[0]?.children ?? [];
  } catch (cause) {
    if (!(cause instanceof InvalidDocument)) throw cause;
    throw new AppError(
      "invalid_request",
      cause.message.replaceAll("pages.0.artboards.0.children", path),
      { cause },
    );
  }
}

/** 给 Agent 看的元素：省掉默认值。 */
export function writeNode(node: DesignNode): Record<string, unknown> {
  const { id, type, name, ...rest } = node;
  const fields = Object.entries(rest).filter(
    ([key, value]) => key !== "children" && value !== DEFAULTS[type][key],
  );
  return {
    id,
    type,
    name,
    ...Object.fromEntries(fields),
    ...(node.type === "frame" && { children: node.children.map(writeNode) }),
  };
}

/** 给 Agent 看的画板，不带元素：没开的自动布局不写。 */
export function writeArtboard(artboard: Artboard): Record<string, unknown> {
  const defaults: Record<string, unknown> = NO_LAYOUT;
  return Object.fromEntries(
    Object.entries(artboard).filter(([key, v]) => key !== "children" && v !== defaults[key]),
  );
}
