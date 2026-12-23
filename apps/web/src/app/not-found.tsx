import { NotFoundMessage } from "../components/not-found-message.tsx";
import { SiteShell } from "../components/site-shell.tsx";

/** 没有匹配到任何页面，或者编辑器里打不开文件：外面没有站点外壳，自己带上。 */
export default function NotFound() {
  return (
    <SiteShell>
      <NotFoundMessage />
    </SiteShell>
  );
}
