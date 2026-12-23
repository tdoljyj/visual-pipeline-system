import { agentApi } from "../../server/api.ts";
import { getAuth } from "../../server/auth.ts";

export const dynamic = "force-dynamic";

const handler = (request: Request) =>
  getAuth().withAgent(request, (req, userId) => agentApi()(req, userId));

export { handler as DELETE, handler as GET, handler as POST };
