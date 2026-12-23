export interface MailContent {
  subject: string;
  html: string;
  text: string;
}

export type MailBlock =
  | { type: "text" | "note"; text: string }
  | { type: "code"; code: string }
  | { type: "link"; label: string; url: string };

export interface MailLayout {
  locale: string;
  subject: string;
  title: string;
  blocks: readonly MailBlock[];
}

const ENTITIES: Record<string, string> = {
  "&": "&amp;",
  "<": "&lt;",
  ">": "&gt;",
  '"': "&quot;",
  "'": "&#39;",
};
const escape = (value: string) => value.replace(/[&<>"']/g, (char) => ENTITIES[char] ?? char);

const FONT = "-apple-system,'Segoe UI','PingFang SC','Microsoft YaHei',sans-serif";

function blockHtml(block: MailBlock): string {
  switch (block.type) {
    case "text":
      return `<p style="margin:0 0 16px;font-size:15px;line-height:1.6;color:#1f1f1f">${escape(block.text)}</p>`;
    case "note":
      return `<p style="margin:24px 0 0;font-size:13px;line-height:1.6;color:#666666">${escape(block.text)}</p>`;
    case "code":
      return `<p style="margin:0 0 16px;font-family:Consolas,Menlo,monospace;font-size:32px;line-height:1.4;letter-spacing:6px;color:#1f1f1f">${escape(block.code)}</p>`;
    case "link":
      return `<p style="margin:0 0 16px;font-size:15px;line-height:1.6"><a href="${escape(block.url)}" style="color:#1f1f1f;font-weight:600">${escape(block.label)}</a></p>`;
  }
}

function blockText(block: MailBlock): string {
  if (block.type === "code") return block.code;
  if (block.type === "link") return `${block.label}: ${block.url}`;
  return block.text;
}

/** 样式写在标签上：多数邮箱客户端不认 <style>。所有文字都转义。 */
export function renderMail({ locale, subject, title, blocks }: MailLayout): MailContent {
  const html = `<!doctype html>
<html lang="${escape(locale)}">
<head><meta charset="utf-8"><meta name="viewport" content="width=device-width"><title>${escape(subject)}</title></head>
<body style="margin:0;padding:32px 16px;background:#ffffff;font-family:${FONT}">
<div style="max-width:480px;margin:0 auto">
<p style="margin:0 0 24px;font-size:15px;font-weight:600;color:#1f1f1f">Whimview</p>
<h1 style="margin:0 0 16px;font-size:22px;line-height:1.4;font-weight:600;color:#1f1f1f">${escape(title)}</h1>
${blocks.map(blockHtml).join("\n")}
</div>
</body>
</html>`;
  const text = [title, ...blocks.map(blockText)].join("\n\n") + "\n";
  return { subject, html, text };
}
