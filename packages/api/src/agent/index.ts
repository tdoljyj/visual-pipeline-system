import { createMcpHandler, McpServer } from "@modelcontextprotocol/server";
import {
  type Actor,
  createFile,
  fileInput,
  getDesign,
  listFiles,
  listProjects,
  saveDesign,
} from "@whimview/core/projects";
import { findPersonalWorkspace } from "@whimview/core/workspace";
import { artboards, type DesignDocument, findArtboard, ICONS } from "@whimview/design-model";
import { AppError, type FileId, newId, type UserId } from "@whimview/shared";
import { z } from "zod";
import type { ApiDeps, Db } from "../env.ts";
import { toAppError } from "../errors.ts";
import { addArtboard, applyEdits, artboardInput, editInput, emptyDocument } from "./edits.ts";
import { writeArtboard, writeNode } from "./format.ts";

const FORMAT = `Layer format (JSON). Every layer needs type, width and height; x and y are relative to the parent's top left corner. Later siblings are drawn on top.
- Common optional fields: id, name, x=0, y=0, opacity=1 (0-1), fill=null, stroke=null, strokeWidth=1, radius=0, hidden=false, locked=false.
- frame: a container that clips its children; children=[...]. Set layout="row" or "column" for auto layout: children are placed in order and their x and y are calculated for you. With it use gap=0, paddingX=0, paddingY=0, justifyContent="start" (start, center, end or between; along the layout direction), alignItems="start" (start, center or end; across it).
- Sizes in auto layout: sizeX (width) and sizeY (height) are "fixed" by default. "fill" on any child of an auto layout parent stretches it to the free space; several share it equally. "hug" on an auto layout frame makes it as large as its children. width or height can be left out where the size is fill or hug. Along the layout direction, a fill child of a hug parent keeps its own size. Setting width or height later turns that side back to fixed.
- text: text, color="#18181b", fontSize=16, fontWeight=400 (400, 500 or 700), align="left" (left, center or right). Text wraps inside width; line height is 1.5 x fontSize, so make height fit the lines.
- button: same as text, centered with 12px side padding; set fill and radius for its look.
- input: same as text; text is the placeholder or value; 12px side padding.
- image: src (an https URL, or empty for a placeholder), alt. Covers its box.
- icon: icon (required), color. One of: ${ICONS.join(", ")}.
Colors are #rrggbb or #rrggbbaa. Prefer auto layout frames for rows, lists and forms, with hug and fill instead of calculated sizes. Artboards take the same layout fields as frames, and hug but not fill. Without layout, artboards and frames do not place children: calculate those positions yourself. Keep layers inside the artboard and do not let text overlap.`;

const INSTRUCTIONS = `Whimview is a design canvas. Use these tools to put editable UI designs on the user's canvas.
Usual flow: list_files or create_file, then add_artboard once per screen, then edit_design for changes. Give the user the returned url so they can open the canvas. Call read_design before changing something that already exists, and leave the rest of the user's work alone.`;

export interface AgentDeps extends Pick<ApiDeps, "db"> {
  /** 本站地址，用来拼画布链接。 */
  baseUrl: string;
  onError: (error: unknown, message: string) => void;
}

/** Agent 编辑时用户可能也在改：别处先保存过就重读再做一遍。 */
const ATTEMPTS = 3;

async function change<T>(
  db: Db,
  actor: Actor,
  fileId: FileId,
  edit: (doc: DesignDocument) => { doc: DesignDocument; result: T },
): Promise<T> {
  for (let attempt = 1; ; attempt++) {
    const { revision, document } = await getDesign(db, actor, fileId);
    const { doc, result } = edit(document ?? emptyDocument());
    try {
      await saveDesign(db, actor, fileId, { revision, document: doc }, { byAgent: true });
      return result;
    } catch (error) {
      const again = error instanceof AppError && error.code === "conflict";
      if (!again || attempt === ATTEMPTS) throw error;
    }
  }
}

function createServer({ db, baseUrl, onError }: AgentDeps, userId: UserId) {
  const server = new McpServer(
    { name: "whimview", title: "Whimview", version: "1.0.0" },
    { instructions: INSTRUCTIONS },
  );
  const url = (id: string) => `${baseUrl}/design/${id}`;
  const fileId = z.uuid().describe("File id: the last part of a canvas url, or from list_files");

  /** 业务错误说给 Agent 听，让它自己改；意料之外的只给编号。 */
  const run = async (work: (actor: Actor) => Promise<unknown>) => {
    try {
      const workspace = await findPersonalWorkspace(db(), userId);
      if (!workspace) throw new AppError("not_found", "No workspace");
      const result = await work({ workspaceId: workspace.id, userId });
      return { content: [{ type: "text" as const, text: JSON.stringify(result) }] };
    } catch (cause) {
      const error = toAppError(cause);
      let text = error.message;
      if (error.status >= 500) {
        const requestId = newId<string>();
        onError(cause, `Agent 工具出错 ${requestId}`);
        text = `Whimview failed, try again later (${requestId})`;
      }
      return { isError: true, content: [{ type: "text" as const, text }] };
    }
  };

  server.registerTool(
    "list_files",
    {
      title: "List design files",
      description: "List the user's design files, most recently changed first, with canvas urls.",
      inputSchema: z.object({
        query: z.string().max(120).optional().describe("Only files whose name contains this"),
      }),
      annotations: { readOnlyHint: true, openWorldHint: false },
    },
    ({ query }) =>
      run(async (actor) => {
        const [{ files, more }, projects] = await Promise.all([
          listFiles(db(), actor, { view: "all", ...(query && { query }) }),
          listProjects(db(), actor),
        ]);
        const names = new Map<string, string>(projects.map((p) => [p.id, p.name]));
        return {
          files: files.map((f) => ({
            id: f.id,
            name: f.name,
            project: f.projectId && names.get(f.projectId),
            updatedAt: f.updatedAt,
            url: url(f.id),
          })),
          more,
        };
      }),
  );

  server.registerTool(
    "create_file",
    {
      title: "Create a design file",
      description: "Create an empty design file. Returns its id and canvas url.",
      inputSchema: z.object({ name: fileInput.shape.name }),
      annotations: { destructiveHint: false, openWorldHint: false },
    },
    ({ name }) =>
      run(async (actor) => {
        const file = await createFile(db(), actor, { name, projectId: null });
        return { id: file.id, name: file.name, url: url(file.id) };
      }),
  );

  server.registerTool(
    "read_design",
    {
      title: "Read a design",
      description:
        "Without artboardId: list the artboards (screens) in a file. With artboardId: return that artboard with all its layers. Fields left out have their default value.",
      inputSchema: z.object({ fileId, artboardId: z.string().optional() }),
      annotations: { readOnlyHint: true, openWorldHint: false },
    },
    (input) =>
      run(async (actor) => {
        const { document } = await getDesign(db(), actor, input.fileId as FileId);
        if (input.artboardId === undefined) {
          const all = document ? artboards(document) : [];
          return {
            url: url(input.fileId),
            artboards: all.map((a) => ({ ...writeArtboard(a), layers: a.children.length })),
          };
        }
        const artboard = document && findArtboard(document, input.artboardId);
        if (!artboard) throw new AppError("not_found", "No artboard with this id in the file");
        return { ...writeArtboard(artboard), children: artboard.children.map(writeNode) };
      }),
  );

  server.registerTool(
    "add_artboard",
    {
      title: "Add a screen to the canvas",
      description: `Add a new artboard (one screen) with its layers to the right of the existing ones. Sizes: desktop 1440x900, tablet 834x1194, mobile 390x844; pass height for longer pages.\n${FORMAT}`,
      inputSchema: artboardInput.extend({ fileId }),
      annotations: { destructiveHint: false, openWorldHint: false },
    },
    ({ fileId: id, ...input }) =>
      run(async (actor) => {
        const artboardId = await change(db(), actor, id as FileId, (doc) => {
          const added = addArtboard(doc, input);
          return { doc: added.doc, result: added.id };
        });
        return { artboardId, url: url(id) };
      }),
  );

  server.registerTool(
    "edit_design",
    {
      title: "Change a design",
      description:
        "Insert, update, move or remove layers and artboards by id. Edits run in order and are saved together: if one is wrong, none is applied. Layers use the format described in add_artboard.",
      inputSchema: z.object({ fileId, edits: z.array(editInput).min(1).max(500) }),
      annotations: { destructiveHint: true, openWorldHint: false },
    },
    ({ fileId: id, edits }) =>
      run(async (actor) => {
        await change(db(), actor, id as FileId, (doc) => ({
          doc: applyEdits(doc, edits),
          result: undefined,
        }));
        return { applied: edits.length, url: url(id) };
      }),
  );

  return server;
}

/** 给 Agent 用的接口（MCP），挂在 /mcp。令牌由登录那边先验过，这里只认 userId。 */
export const createAgentApi = (deps: AgentDeps) => (request: Request, userId: UserId) =>
  createMcpHandler(() => createServer(deps, userId), {
    onerror: (error) => deps.onError(error, "Agent 请求处理失败"),
  }).fetch(request);
