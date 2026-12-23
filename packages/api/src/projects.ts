import { createRoute, OpenAPIHono, z } from "@hono/zod-openapi";
import {
  type Actor,
  changeFile,
  changeProject,
  copyFile,
  createFile,
  createProject,
  designInput,
  fileCopyInput,
  fileInput,
  filePatch,
  getDesign,
  getDesignRevision,
  getDesignVersion,
  listDesignVersions,
  nameDesignVersion,
  projectInput,
  projectPatch,
  renameDesignVersion,
  restoreDesignVersion,
  restoreFile,
  saveDesign,
  setFavorite,
  trashFile,
  type Version,
  versionInput,
  versionPatch,
  versionRestoreInput,
} from "@whimview/core/projects";
import {
  AppError,
  type FileId,
  type ProjectId,
  type VersionId,
  type WorkspaceId,
} from "@whimview/shared";
import type { Context, MiddlewareHandler } from "hono";
import { bodyLimit } from "hono/body-limit";
import type { ApiDeps, ApiEnv } from "./env.ts";
import { errorResponses } from "./errors.ts";

const time = z.date().openapi({ type: "string", format: "date-time" });

const project = z
  .object({
    id: z.uuid(),
    name: z.string(),
    archivedAt: time.nullable(),
    createdAt: time,
    updatedAt: time,
  })
  .openapi("Project");

const file = z
  .object({
    id: z.uuid(),
    name: z.string(),
    projectId: z.uuid().nullable(),
    createdAt: time,
    updatedAt: time,
  })
  .openapi("File");

const design = z
  .object({
    revision: z.int().openapi({ description: "每保存一次加一；0 表示还没保存过" }),
    document: z.unknown().openapi({ type: "object", description: "设计稿；没保存过时为 null" }),
  })
  .openapi("Design");
const version = z
  .object({
    id: z.uuid(),
    revision: z.int().openapi({ description: "当时设计稿的编号" }),
    name: z.string().nullable().openapi({ description: "没有名字的是自动留的，30 天后清理" }),
    savedAt: time,
    savedBy: z.string().nullable().openapi({ description: "存这一稿的人；账号删了为 null" }),
    agent: z.boolean().openapi({ description: "是不是由他连接的 Agent 改的" }),
  })
  .openapi("DesignVersion");
const versionPage = z
  .object({
    versions: z.array(version),
    more: z.boolean().openapi({ description: "后面还有更早的" }),
  })
  .openapi("DesignVersionPage");
/** 一份设计稿最大这么多字节。 */
const DESIGN_MAX = 10 * 1024 * 1024;

const inWorkspace = z.object({ workspaceId: z.uuid() });
const oneProject = inWorkspace.extend({ projectId: z.uuid() });
const oneFile = inWorkspace.extend({ fileId: z.uuid() });
const oneVersion = oneFile.extend({ versionId: z.uuid() });

const body = <T extends z.ZodType>(schema: T) => ({
  required: true,
  content: { "application/json": { schema } },
});
const json = <T extends z.ZodType>(description: string, schema: T) => ({
  description,
  content: { "application/json": { schema } },
});
const done = { 204: { description: "完成" } };
const errors = errorResponses("invalid_request", "unauthenticated", "forbidden", "not_found");
const errorsWithConflict = { ...errors, ...errorResponses("conflict") };

const PROJECTS = "/workspaces/{workspaceId}/projects";
const FILES = "/workspaces/{workspaceId}/files";

const postProject = createRoute({
  method: "post",
  path: PROJECTS,
  tags: ["projects"],
  summary: "新建项目",
  request: { params: inWorkspace, body: body(projectInput) },
  responses: { 201: json("新项目", project), ...errors },
});

const patchProject = createRoute({
  method: "patch",
  path: `${PROJECTS}/{projectId}`,
  tags: ["projects"],
  summary: "给项目改名、归档或取消归档",
  request: { params: oneProject, body: body(projectPatch) },
  responses: { 200: json("改后的项目", project), ...errors },
});

const postFile = createRoute({
  method: "post",
  path: FILES,
  tags: ["files"],
  summary: "新建文件",
  request: { params: inWorkspace, body: body(fileInput) },
  responses: { 201: json("新文件", file), ...errorsWithConflict },
});

const patchFile = createRoute({
  method: "patch",
  path: `${FILES}/{fileId}`,
  tags: ["files"],
  summary: "给文件改名或移动，projectId 传 null 是移出项目",
  request: { params: oneFile, body: body(filePatch) },
  responses: { 200: json("改后的文件", file), ...errorsWithConflict },
});

const postCopy = createRoute({
  method: "post",
  path: `${FILES}/{fileId}/copy`,
  tags: ["files"],
  summary: "复制文件",
  request: { params: oneFile, body: body(fileCopyInput) },
  responses: { 201: json("复制出来的文件", file), ...errors },
});

const deleteFile = createRoute({
  method: "delete",
  path: `${FILES}/{fileId}`,
  tags: ["files"],
  summary: "移到回收站，30 天后清除",
  request: { params: oneFile },
  responses: { ...done, ...errors },
});

const postRestore = createRoute({
  method: "post",
  path: `${FILES}/{fileId}/restore`,
  tags: ["files"],
  summary: "从回收站恢复",
  request: { params: oneFile },
  responses: { 200: json("恢复的文件", file), ...errors },
});

const putFavorite = createRoute({
  method: "put",
  path: `${FILES}/{fileId}/favorite`,
  tags: ["files"],
  summary: "收藏",
  request: { params: oneFile },
  responses: { ...done, ...errors },
});

const deleteFavorite = createRoute({
  method: "delete",
  path: `${FILES}/{fileId}/favorite`,
  tags: ["files"],
  summary: "取消收藏",
  request: { params: oneFile },
  responses: { ...done, ...errors },
});

const getFileDesign = createRoute({
  method: "get",
  path: `${FILES}/{fileId}/design`,
  tags: ["files"],
  summary: "读取设计稿",
  request: { params: oneFile },
  responses: { 200: json("设计稿", design), ...errors },
});

const getFileRevision = createRoute({
  method: "get",
  path: `${FILES}/{fileId}/design/revision`,
  tags: ["files"],
  summary: "只读取设计稿的编号，用来看别处有没有改过",
  request: { params: oneFile },
  responses: { 200: json("编号", design.pick({ revision: true })), ...errors },
});

const designLimit: MiddlewareHandler<ApiEnv> = bodyLimit({
  maxSize: DESIGN_MAX,
  onError: () => {
    throw new AppError("invalid_request", "Design is too large");
  },
});

const putFileDesign = createRoute({
  method: "put",
  path: `${FILES}/{fileId}/design`,
  tags: ["files"],
  summary: "保存设计稿；revision 填改之前的编号，别处先保存过就返回 conflict",
  request: { params: oneFile, body: body(designInput) },
  middleware: designLimit,
  responses: { 200: json("新编号", design.pick({ revision: true })), ...errorsWithConflict },
});

const VERSIONS = `${FILES}/{fileId}/design/versions`;

const getVersions = createRoute({
  method: "get",
  path: VERSIONS,
  tags: ["files"],
  summary: "版本历史，从新到旧，每页 50 条",
  request: {
    params: oneFile,
    query: z.object({
      before: z.coerce
        .number()
        .int()
        .min(1)
        .max(2 ** 31 - 1)
        .optional()
        .openapi({ description: "上一页最后一条的 revision" }),
    }),
  },
  responses: { 200: json("一页版本", versionPage), ...errors },
});

const getVersion = createRoute({
  method: "get",
  path: `${VERSIONS}/{versionId}`,
  tags: ["files"],
  summary: "读以前某个版本的设计稿",
  request: { params: oneVersion },
  responses: { 200: json("设计稿", design), ...errors },
});

const postVersion = createRoute({
  method: "post",
  path: VERSIONS,
  tags: ["files"],
  summary: "给现在的设计稿起名留一版；revision 是现在的编号",
  request: { params: oneFile, body: body(versionInput) },
  responses: { 201: json("留下的版本", version), ...errorsWithConflict },
});

const patchVersion = createRoute({
  method: "patch",
  path: `${VERSIONS}/{versionId}`,
  tags: ["files"],
  summary: "给版本改名；name 传 null 是去掉名字，变回自动留的",
  request: { params: oneVersion, body: body(versionPatch) },
  responses: { 200: json("改后的版本", version), ...errors },
});

const postVersionRestore = createRoute({
  method: "post",
  path: `${VERSIONS}/{versionId}/restore`,
  tags: ["files"],
  summary: "退回到以前的版本；revision 是现在的编号，现在的样子会先留一版",
  request: { params: oneVersion, body: body(versionRestoreInput) },
  responses: { 200: json("新编号", design.pick({ revision: true })), ...errorsWithConflict },
});

const showVersion = ({ byAgent, ...row }: Version) => ({ ...row, agent: byAgent });

export function projectRoutes({ db, getUser }: Pick<ApiDeps, "db" | "getUser">) {
  const actor = async (c: Context<ApiEnv>, workspaceId: string): Promise<Actor> => {
    const user = await getUser(c.req.raw.headers);
    if (!user) throw new AppError("unauthenticated", "请先登录");
    return { workspaceId: workspaceId as WorkspaceId, userId: user.id };
  };
  // 返回前按接口定义过一遍，没写进定义的字段不会漏出去。
  return new OpenAPIHono<ApiEnv>()
    .openapi(postProject, async (c) => {
      const me = await actor(c, c.req.valid("param").workspaceId);
      return c.json(project.parse(await createProject(db(), me, c.req.valid("json"))), 201);
    })
    .openapi(patchProject, async (c) => {
      const { workspaceId, projectId } = c.req.valid("param");
      const me = await actor(c, workspaceId);
      const row = await changeProject(db(), me, projectId as ProjectId, c.req.valid("json"));
      return c.json(project.parse(row), 200);
    })
    .openapi(postFile, async (c) => {
      const me = await actor(c, c.req.valid("param").workspaceId);
      return c.json(file.parse(await createFile(db(), me, c.req.valid("json"))), 201);
    })
    .openapi(patchFile, async (c) => {
      const { workspaceId, fileId } = c.req.valid("param");
      const me = await actor(c, workspaceId);
      const row = await changeFile(db(), me, fileId as FileId, c.req.valid("json"));
      return c.json(file.parse(row), 200);
    })
    .openapi(postCopy, async (c) => {
      const { workspaceId, fileId } = c.req.valid("param");
      const me = await actor(c, workspaceId);
      const row = await copyFile(db(), me, fileId as FileId, c.req.valid("json"));
      return c.json(file.parse(row), 201);
    })
    .openapi(deleteFile, async (c) => {
      const { workspaceId, fileId } = c.req.valid("param");
      await trashFile(db(), await actor(c, workspaceId), fileId as FileId);
      return c.body(null, 204);
    })
    .openapi(postRestore, async (c) => {
      const { workspaceId, fileId } = c.req.valid("param");
      const row = await restoreFile(db(), await actor(c, workspaceId), fileId as FileId);
      return c.json(file.parse(row), 200);
    })
    .openapi(getFileDesign, async (c) => {
      const { workspaceId, fileId } = c.req.valid("param");
      const row = await getDesign(db(), await actor(c, workspaceId), fileId as FileId);
      return c.json(row, 200);
    })
    .openapi(getFileRevision, async (c) => {
      const { workspaceId, fileId } = c.req.valid("param");
      const me = await actor(c, workspaceId);
      return c.json({ revision: await getDesignRevision(db(), me, fileId as FileId) }, 200);
    })
    .openapi(putFileDesign, async (c) => {
      const { workspaceId, fileId } = c.req.valid("param");
      const me = await actor(c, workspaceId);
      const revision = await saveDesign(db(), me, fileId as FileId, c.req.valid("json"));
      return c.json({ revision }, 200);
    })
    .openapi(getVersions, async (c) => {
      const { workspaceId, fileId } = c.req.valid("param");
      const me = await actor(c, workspaceId);
      const page = await listDesignVersions(db(), me, fileId as FileId, c.req.valid("query"));
      return c.json({ versions: page.versions.map(showVersion), more: page.more }, 200);
    })
    .openapi(getVersion, async (c) => {
      const { workspaceId, fileId, versionId } = c.req.valid("param");
      const me = await actor(c, workspaceId);
      const row = await getDesignVersion(db(), me, fileId as FileId, versionId as VersionId);
      return c.json(row, 200);
    })
    .openapi(postVersion, async (c) => {
      const { workspaceId, fileId } = c.req.valid("param");
      const me = await actor(c, workspaceId);
      const row = await nameDesignVersion(db(), me, fileId as FileId, c.req.valid("json"));
      return c.json(showVersion(row), 201);
    })
    .openapi(patchVersion, async (c) => {
      const { workspaceId, fileId, versionId } = c.req.valid("param");
      const me = await actor(c, workspaceId);
      const input = c.req.valid("json");
      const id = versionId as VersionId;
      return c.json(
        showVersion(await renameDesignVersion(db(), me, fileId as FileId, id, input)),
        200,
      );
    })
    .openapi(postVersionRestore, async (c) => {
      const { workspaceId, fileId, versionId } = c.req.valid("param");
      const me = await actor(c, workspaceId);
      const input = c.req.valid("json");
      const id = versionId as VersionId;
      const revision = await restoreDesignVersion(db(), me, fileId as FileId, id, input);
      return c.json({ revision }, 200);
    })
    .openapi(putFavorite, async (c) => {
      const { workspaceId, fileId } = c.req.valid("param");
      await setFavorite(db(), await actor(c, workspaceId), fileId as FileId, true);
      return c.body(null, 204);
    })
    .openapi(deleteFavorite, async (c) => {
      const { workspaceId, fileId } = c.req.valid("param");
      await setFavorite(db(), await actor(c, workspaceId), fileId as FileId, false);
      return c.body(null, 204);
    });
}
