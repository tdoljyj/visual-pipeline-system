import { createRoute, OpenAPIHono, z } from "@hono/zod-openapi";
import {
  type Actor,
  changeFile,
  changeProject,
  copyFile,
  createFile,
  createProject,
  fileCopyInput,
  fileInput,
  filePatch,
  projectInput,
  projectPatch,
  restoreFile,
  setFavorite,
  trashFile,
} from "@whimview/core/projects";
import { AppError, type FileId, type ProjectId, type WorkspaceId } from "@whimview/shared";
import type { Context } from "hono";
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

const inWorkspace = z.object({ workspaceId: z.uuid() });
const oneProject = inWorkspace.extend({ projectId: z.uuid() });
const oneFile = inWorkspace.extend({ fileId: z.uuid() });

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
