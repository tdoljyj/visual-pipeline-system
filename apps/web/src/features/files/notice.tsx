import { Note } from "@whimview/ui";

/** 容器一直在，读屏软件才会念出后来出现的内容。 */
export function Notice({ notice }: { notice: { tone: "succ" | "err"; text: string } | null }) {
  return <div role="status">{notice && <Note tone={notice.tone}>{notice.text}</Note>}</div>;
}
