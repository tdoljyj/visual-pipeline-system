import {
  type Artboard,
  apply,
  contains,
  type DesignDocument,
  type Device,
  findArtboard,
  findNode,
  fixedSize,
  nextArtboardPosition,
  NO_LAYOUT,
  type Op,
  SCHEMA_VERSION,
} from "@whimview/design-model";
import { AppError, newId } from "@whimview/shared";
import { z } from "zod";
import { checkFields, readNodes } from "./format.ts";

const SIZES: Record<Exclude<Device, "custom">, { width: number; height: number }> = {
  desktop: { width: 1440, height: 900 },
  tablet: { width: 834, height: 1194 },
  mobile: { width: 390, height: 844 },
};

// 元素可以层层嵌套，不少 Agent 不认递归的参数说明；这里只说是对象，格式写在工具说明里，由 readNodes 校验。
const node = z.record(z.string(), z.unknown());
const id = z.string().describe("Layer or artboard id");

export const artboardInput = z.object({
  name: z.string().min(1).max(200).describe("Screen name, e.g. Sign in"),
  device: z.enum(["desktop", "tablet", "mobile", "custom"]).default("desktop"),
  width: z.number().optional().describe("Defaults to the device width; required for custom"),
  height: z.number().optional().describe("Defaults to the device height; required for custom"),
  fill: z.string().default("#ffffff").describe("Background, #rrggbb"),
  layout: z.enum(["none", "row", "column"]).optional().describe("Auto layout, as on a frame"),
  gap: z.number().optional(),
  paddingX: z.number().optional(),
  paddingY: z.number().optional(),
  justifyContent: z.enum(["start", "center", "end", "between"]).optional(),
  alignItems: z.enum(["start", "center", "end"]).optional(),
  sizeX: z.enum(["fixed", "hug"]).optional().describe("hug: width follows the layers"),
  sizeY: z.enum(["fixed", "hug"]).optional().describe("hug: height follows the layers"),
  children: z.array(node).describe("Layers, back to front"),
});

export const editInput = z.discriminatedUnion("action", [
  z.object({
    action: z.literal("insert"),
    parentId: z.string().describe("Artboard or frame id"),
    index: z.number().int().min(0).optional().describe("Stacking position; defaults to the front"),
    node,
  }),
  z.object({
    action: z.literal("update"),
    id,
    fields: node.describe("Only the fields to change"),
  }),
  z.object({
    action: z.literal("move"),
    id,
    parentId: z.string().describe("Artboard or frame id; x and y become relative to it"),
    index: z.number().int().min(0).optional(),
  }),
  z.object({ action: z.literal("remove"), id }),
]);
export type Edit = z.output<typeof editInput>;

const ARTBOARD_FIELDS = [
  ...["name", "device", "x", "y", "width", "height", "fill"],
  ...Object.keys(NO_LAYOUT),
];

const invalid = (message: string) => new AppError("invalid_request", message);
const missing = (target: string) =>
  new AppError("not_found", `No layer or artboard with id ${target}. Call read_design again.`);

export const emptyDocument = (): DesignDocument => ({
  schemaVersion: SCHEMA_VERSION,
  pages: [{ id: newId(), name: "Page 1", artboards: [] }],
});

/** 新画板放在已有画板的右边。 */
export function addArtboard(
  doc: DesignDocument,
  {
    children,
    device,
    name,
    fill,
    width: inputWidth,
    height: inputHeight,
    ...input
  }: z.output<typeof artboardInput>,
): { doc: DesignDocument; id: string } {
  const page = doc.pages[0];
  if (!page) throw invalid("The design has no page");
  const size = device === "custom" ? undefined : SIZES[device];
  const width = inputWidth ?? size?.width;
  const height = inputHeight ?? size?.height;
  if (width === undefined || height === undefined) {
    throw invalid("A custom artboard needs width and height");
  }
  const layout = Object.fromEntries(Object.entries(input).filter(([, v]) => v !== undefined));
  const artboard: Artboard = {
    id: newId(),
    name,
    device,
    ...nextArtboardPosition(doc),
    width,
    height,
    fill,
    ...NO_LAYOUT,
    ...layout,
    children: readNodes(children),
  };
  const op: Op = {
    type: "insertArtboard",
    pageId: page.id,
    index: page.artboards.length,
    artboard,
  };
  return { doc: apply(doc, [op]).doc, id: artboard.id };
}

function childrenCount(doc: DesignDocument, parentId: string): number {
  const place = findNode(doc, parentId);
  const parent = findArtboard(doc, parentId) ?? (place?.node.type === "frame" && place.node);
  if (parent) return parent.children.length;
  throw place ? invalid(`${parentId} is not a frame or an artboard`) : missing(parentId);
}

function toOp(doc: DesignDocument, edit: Edit, path: string): Op {
  switch (edit.action) {
    case "insert": {
      const end = childrenCount(doc, edit.parentId);
      const [inserted] = readNodes([edit.node], `${path}.node`);
      if (!inserted) throw invalid(`${path}: node is required`);
      const index = Math.min(edit.index ?? end, end);
      return { type: "insert", parentId: edit.parentId, index, node: inserted };
    }
    case "update": {
      if (findArtboard(doc, edit.id)) {
        const unknown = Object.keys(edit.fields).filter((key) => !ARTBOARD_FIELDS.includes(key));
        if (unknown.length > 0) {
          throw invalid(
            `${path}: unknown field ${unknown.join(", ")}. An artboard accepts: ${ARTBOARD_FIELDS.join(", ")}`,
          );
        }
        return { type: "setArtboard", id: edit.id, patch: fixedSize(edit.fields) };
      }
      const place = findNode(doc, edit.id);
      if (!place) throw missing(edit.id);
      checkFields(place.node.type, edit.fields, [], path);
      // 值合不合规在保存时统一校验。
      return { type: "set", id: edit.id, patch: fixedSize(edit.fields) };
    }
    case "move": {
      const place = findNode(doc, edit.id);
      if (!place) throw missing(edit.id);
      const end = childrenCount(doc, edit.parentId);
      if (contains(place.node, edit.parentId)) {
        throw invalid(`${path}: a layer cannot move into itself`);
      }
      return {
        type: "move",
        id: edit.id,
        parentId: edit.parentId,
        index: Math.min(edit.index ?? end, end),
      };
    }
    case "remove":
      if (findArtboard(doc, edit.id)) return { type: "removeArtboard", id: edit.id };
      if (findNode(doc, edit.id)) return { type: "remove", id: edit.id };
      throw missing(edit.id);
  }
}

/** 按顺序执行；有一条不对就整批都不生效。 */
export const applyEdits = (doc: DesignDocument, edits: readonly Edit[]): DesignDocument =>
  edits.reduce((now, edit, i) => apply(now, [toOp(now, edit, `edits.${String(i)}`)]).doc, doc);
