import { z } from "zod";

export const SCHEMA_VERSION = 3;

/** 坐标和尺寸的上限，足够放下任何页面，又不会让浏览器画不动。 */
export const LENGTH_MAX = 100_000;

export const ICONS = [
  "arrow-left",
  "arrow-right",
  "bell",
  "calendar",
  "check",
  "chevron-down",
  "chevron-right",
  "circle-user",
  "heart",
  "house",
  "image",
  "mail",
  "map-pin",
  "menu",
  "message-circle",
  "phone",
  "plus",
  "search",
  "settings",
  "share",
  "shopping-cart",
  "star",
  "trash",
  "x",
] as const;
export type IconName = (typeof ICONS)[number];

// 零字节和不成对的代理字符数据库存不下。
const text = (max: number) =>
  z
    .string()
    .max(max)
    .refine((s) => !s.includes("\0") && s.isWellFormed(), "Invalid characters");

const id = z.string().regex(/^[\w-]{1,64}$/);
const name = text(200);
const position = z.number().min(-LENGTH_MAX).max(LENGTH_MAX);
const length = z.number().min(1).max(LENGTH_MAX);
/** #rrggbb 或 #rrggbbaa。 */
export const color = z.string().regex(/^#(?:[\da-f]{6}|[\da-f]{8})$/i);

// 旧版本没有下面带默认值的字段，补上默认值以后样子不变。

/** 宽或高怎么定：固定，或者填满开了自动布局的上一层。 */
const sizing = z.enum(["fixed", "fill"]).default("fixed");
/** 容器还能随内容，只在自己开了自动布局时起作用。 */
const frameSizing = z.enum(["fixed", "fill", "hug"]).default("fixed");
const artboardSizing = z.enum(["fixed", "hug"]).default("fixed");

const base = {
  id,
  name,
  /** 相对上一层左上角。 */
  x: position,
  y: position,
  width: length,
  height: length,
  sizeX: sizing,
  sizeY: sizing,
  hidden: z.boolean(),
  locked: z.boolean(),
  opacity: z.number().min(0).max(1),
  fill: color.nullable(),
  stroke: color.nullable(),
  strokeWidth: z.number().min(0).max(1000),
  radius: z.number().min(0).max(10_000),
};

const typography = {
  text: text(20_000),
  color,
  fontSize: z.number().min(1).max(1000),
  fontWeight: z.union([z.literal(400), z.literal(500), z.literal(700)]),
  align: z.enum(["left", "center", "right"]),
};

const leaf = [
  z.object({ ...base, ...typography, type: z.literal("text") }),
  z.object({ ...base, ...typography, type: z.literal("button") }),
  z.object({ ...base, ...typography, type: z.literal("input") }),
  z.object({
    ...base,
    type: z.literal("image"),
    /** 空表示还没选图。只收 https，别的协议可能带脚本。 */
    src: text(2048).refine((s) => s === "" || /^https:\/\//i.test(s), "Must be an https URL"),
    alt: text(500),
  }),
  z.object({ ...base, type: z.literal("icon"), icon: z.enum(ICONS), color }),
] as const;

const spacing = z.number().min(0).max(LENGTH_MAX);

const autoLayout = {
  layout: z.enum(["none", "row", "column"]).default("none"),
  gap: spacing.default(0),
  paddingX: spacing.default(0),
  paddingY: spacing.default(0),
  /** 沿排列方向。 */
  justifyContent: z.enum(["start", "center", "end", "between"]).default("start"),
  /** 垂直于排列方向。 */
  alignItems: z.enum(["start", "center", "end"]).default("start"),
};

/** 新建画板和容器时用：大小固定，不开自动布局。 */
export const NO_LAYOUT = {
  sizeX: "fixed",
  sizeY: "fixed",
  layout: "none",
  gap: 0,
  paddingX: 0,
  paddingY: 0,
  justifyContent: "start",
  alignItems: "start",
} as const;

const frameFields = z.object({
  ...base,
  ...autoLayout,
  type: z.literal("frame"),
  sizeX: frameSizing,
  sizeY: frameSizing,
});

export type FrameNode = z.output<typeof frameFields> & { children: DesignNode[] };
export type DesignNode = z.output<(typeof leaf)[number]> | FrameNode;

const node: z.ZodType<DesignNode> = z.lazy(() =>
  z.discriminatedUnion("type", [...leaf, frameFields.extend({ children: z.array(node) })]),
);

const artboard = z.object({
  id,
  name,
  device: z.enum(["desktop", "tablet", "mobile", "custom"]),
  /** 在画布上的位置。 */
  x: position,
  y: position,
  width: length,
  height: length,
  sizeX: artboardSizing,
  sizeY: artboardSizing,
  ...autoLayout,
  fill: color,
  children: z.array(node),
});

export const documentSchema = z.object({
  schemaVersion: z.literal(SCHEMA_VERSION),
  pages: z.array(z.object({ id, name, artboards: z.array(artboard) })).min(1),
});

export type DesignDocument = z.output<typeof documentSchema>;
export type Page = DesignDocument["pages"][number];
export type Artboard = z.output<typeof artboard>;
export type Device = Artboard["device"];
export type NodeType = DesignNode["type"];
export type NodeOf<T extends NodeType> = Extract<DesignNode, { type: T }>;

type Keys<T> = T extends unknown ? Exclude<keyof T, "id" | "type" | "children"> : never;
type ValueOf<T, K extends PropertyKey> = T extends unknown
  ? K extends keyof T
    ? T[K]
    : never
  : never;
/** 任一种元素的属性；元素没有的属性会被忽略，所以能对多选直接用。 */
export type NodePatch = { [K in Keys<DesignNode>]?: ValueOf<DesignNode, K> };
export type ArtboardPatch = Partial<Omit<Artboard, "id" | "children">>;
