import type { Artboard, DesignNode } from "@whimview/design-model";
import { renderToStaticMarkup } from "react-dom/server";
import { expect, test } from "vitest";
import { ArtboardView } from "./index.tsx";

const box = {
  name: "n",
  x: 10,
  y: 20,
  width: 100,
  height: 50,
  hidden: false,
  locked: false,
  opacity: 1,
  fill: null,
  stroke: null,
  strokeWidth: 0,
  radius: 0,
};
const type = { color: "#111111", fontSize: 16, fontWeight: 400, align: "left" } as const;
const render = (...children: DesignNode[]) => {
  const artboard: Artboard = {
    id: "a",
    name: "a",
    device: "mobile",
    x: 0,
    y: 0,
    width: 390,
    height: 844,
    fill: "#ffffff",
    children,
  };
  return renderToStaticMarkup(<ArtboardView artboard={artboard} />);
};

test("嵌套元素都画出来，隐藏的不画", () => {
  const html = render({
    ...box,
    id: "f",
    type: "frame",
    layout: "none",
    gap: 0,
    paddingX: 0,
    paddingY: 0,
    justifyContent: "start",
    alignItems: "start",
    children: [
      { ...box, ...type, id: "t", type: "text", text: "你好" },
      { ...box, ...type, id: "h", type: "text", text: "看不见", hidden: true },
    ],
  });
  expect(html).toContain('data-node-id="t"');
  expect(html).toContain("你好");
  expect(html).not.toContain("看不见");
});

test("文字里的标签只当文字显示", () => {
  const text = "<img src=x onerror=alert(1)>";
  expect(render({ ...box, ...type, id: "b", type: "button", text })).not.toContain("<img");
});

test("按钮和输入框不能交互，图片不带来源地址", () => {
  const html = render(
    { ...box, ...type, id: "i", type: "input", text: "邮箱" },
    { ...box, id: "p", type: "image", src: "https://example.com/a.png", alt: "图" },
    { ...box, id: "c", type: "icon", icon: "heart", color: "#111111" },
  );
  expect(html).not.toMatch(/<(input|button)/);
  expect(html).toMatch(/<img[^>]*referrerPolicy="no-referrer"/i);
  expect(html).toContain("<svg");
});
