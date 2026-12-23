import { getAuth } from "../../../server/auth.ts";

export const dynamic = "force-dynamic";

/** Agent 从这里查到去哪里登录。只有登录组件认得的地址有内容，其余是 404。 */
export const GET = (request: Request) => getAuth().handler(request);
