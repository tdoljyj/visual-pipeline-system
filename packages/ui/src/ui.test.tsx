import { cleanup, fireEvent, render, screen, waitFor } from "@testing-library/react";
import userEvent from "@testing-library/user-event";
import { readFile } from "node:fs/promises";
import { tokens } from "@whimview/tokens";
import { useState } from "react";
import { afterEach, expect, test, vi } from "vitest";
import {
  Button,
  ButtonLink,
  Chip,
  Field,
  Input,
  InputModality,
  Menu,
  Picker,
  ProgressLine,
  Sheet,
  Steps,
  Switch,
} from "./index.ts";

afterEach(cleanup);

test("按钮忙时不响应点击、不重复提交，但焦点还在", async () => {
  const onClick = vi.fn();
  const onSubmit = vi.fn((e: { preventDefault: () => void }) => e.preventDefault());
  const view = (busy: boolean) => (
    <form onSubmit={onSubmit}>
      <Button type="submit" busy={busy} onClick={onClick}>
        保存
      </Button>
    </form>
  );
  const { rerender } = render(view(false));
  const button = screen.getByRole("button", { name: "保存" });
  await userEvent.click(button);
  expect(onSubmit).toHaveBeenCalledTimes(1);

  rerender(view(true));
  fireEvent.click(button);
  expect(onSubmit).toHaveBeenCalledTimes(1);
  expect(onClick).toHaveBeenCalledTimes(1);
  expect(document.activeElement).toBe(button);
  expect(button.getAttribute("aria-busy")).toBe("true");
});

test("按钮默认不会提交表单", async () => {
  const onSubmit = vi.fn();
  render(
    <form onSubmit={onSubmit}>
      <Button>取消</Button>
    </form>,
  );
  await userEvent.click(screen.getByRole("button"));
  expect(onSubmit).not.toHaveBeenCalled();
});

test("ButtonLink 可以把样式交给框架的链接组件", () => {
  render(
    <ButtonLink asChild variant="ghost" className="extra">
      <a href="/ui">组件</a>
    </ButtonLink>,
  );
  const link = screen.getByRole("link", { name: "组件" });
  expect(link.getAttribute("href")).toBe("/ui");
  expect(link.className).toBe("wv-btn extra");
});

test("Field 把标签、提示和报错关联到输入框", () => {
  const view = (error?: string) => (
    <Field label="名称" hint="最多 40 字" error={error}>
      {(control) => <Input {...control} />}
    </Field>
  );
  const { rerender } = render(view());
  const input = screen.getByLabelText("名称");
  const message = () => document.getElementById(input.getAttribute("aria-describedby")!);
  expect(message()?.textContent).toBe("最多 40 字");
  expect(input.getAttribute("aria-invalid")).toBeNull();

  rerender(view("不能为空"));
  expect(message()?.textContent).toBe("不能为空");
  expect(input.getAttribute("aria-invalid")).toBe("true");
});

test("开关和筛选项会报出自己的状态", async () => {
  render(
    <>
      <Switch aria-label="自动保存" />
      <Chip selected>全部</Chip>
    </>,
  );
  const toggle = screen.getByRole("switch", { name: "自动保存" });
  await userEvent.click(toggle);
  expect(toggle.getAttribute("aria-checked")).toBe("true");
  expect(screen.getByRole("button", { name: "全部" }).getAttribute("aria-pressed")).toBe("true");
});

test("Picker 用键盘就能选", async () => {
  function Demo() {
    const [value, setValue] = useState<"system" | "dark">("system");
    return (
      <Picker
        label="主题"
        value={value}
        onChange={setValue}
        options={[
          { value: "system", label: "跟随系统" },
          { value: "dark", label: "深色" },
        ]}
      />
    );
  }
  render(<Demo />);
  const user = userEvent.setup();
  await user.tab();
  await user.keyboard("{Enter}");
  expect(
    (await screen.findByRole("menuitemradio", { name: "跟随系统" })).getAttribute("aria-checked"),
  ).toBe("true");
  await user.keyboard("{ArrowDown}{Enter}");
  await waitFor(() => expect(screen.getByRole("button").textContent).toBe("主题深色"));
});

test("Sheet 打开后有标题，按 Esc 关闭，焦点回到触发按钮", async () => {
  render(
    <Sheet trigger={<Button>打开</Button>} title="详情" closeLabel="关闭">
      内容
    </Sheet>,
  );
  const trigger = screen.getByRole("button", { name: "打开" });
  await userEvent.click(trigger);
  await screen.findByRole("dialog", { name: "详情" });
  expect(screen.getByRole("button", { name: "关闭" })).toBeTruthy();
  await userEvent.keyboard("{Escape}");
  await waitFor(() => expect(screen.queryByRole("dialog")).toBeNull());
  await waitFor(() => expect(document.activeElement).toBe(trigger));
});

test("没有触发按钮的 Sheet 关闭后，焦点回到打开前的位置", async () => {
  const view = (open: boolean) => (
    <>
      <Button>保存</Button>
      <Sheet open={open} title="确认" closeLabel="关闭">
        内容
      </Sheet>
    </>
  );
  const { rerender } = render(view(false));
  const button = screen.getByRole("button", { name: "保存" });
  button.focus();
  rerender(view(true));
  await screen.findByRole("dialog", { name: "确认" });
  await waitFor(() => expect(document.activeElement).not.toBe(button));
  rerender(view(false));
  await waitFor(() => expect(document.activeElement).toBe(button));
});

test("步骤标出当前项，进度超出范围按边界算", () => {
  render(
    <>
      <Steps
        label="进度"
        steps={[
          { id: "a", title: "需求", state: "done" },
          { id: "b", title: "方向", state: "current" },
        ]}
      />
      <ProgressLine value={1.4} label="完成度" />
    </>,
  );
  expect(screen.getAllByRole("listitem").map((li) => li.getAttribute("aria-current"))).toEqual([
    null,
    "step",
  ]);
  expect(screen.getByRole("progressbar").getAttribute("aria-valuenow")).toBe("100");
});

test("Menu 选中后焦点先回到按钮再执行操作，直接关掉不执行", async () => {
  const user = userEvent.setup();
  const focused: (string | null | undefined)[] = [];
  const onSelect = vi.fn(() => {
    focused.push(document.activeElement?.getAttribute("aria-label"));
  });
  render(<Menu label="更多" items={[{ label: "改名", onSelect }]} />);
  const button = screen.getByRole("button", { name: "更多" });

  await user.click(button);
  await user.keyboard("{Escape}");
  expect(onSelect).not.toHaveBeenCalled();
  await waitFor(() => expect(document.activeElement).toBe(button));

  await user.click(button);
  await user.click(screen.getByRole("menuitem", { name: "改名" }));
  await waitFor(() => expect(onSelect).toHaveBeenCalledOnce());
  expect(focused).toEqual(["更多"]);
});

test("InputModality 分得清键盘和鼠标，组合键不算", () => {
  const { unmount } = render(<InputModality />);
  const mode = () => document.documentElement.dataset["input"];
  expect(mode()).toBeUndefined();
  fireEvent.pointerDown(document.body);
  expect(mode()).toBe("mouse");
  fireEvent.keyDown(document.body, { key: "c", ctrlKey: true });
  expect(mode()).toBe("mouse");
  fireEvent.keyDown(document.body, { key: "Tab" });
  expect(mode()).toBe("kbd");
  unmount();
  expect(mode()).toBeUndefined();
});

test("样式里引用的变量都在 tokens.json 里有定义", async () => {
  const css = await readFile(`${import.meta.dirname}/styles.css`, "utf8");
  const { color, reducedMotion, ...groups } = tokens;
  expect(reducedMotion).toBeDefined();
  const defined = new Set([
    "note-dot",
    ...Object.keys(color.light).map((name) => `c-${name}`),
    ...Object.entries(groups).flatMap(([g, values]) => Object.keys(values).map((n) => `${g}-${n}`)),
  ]);
  const used = [...css.matchAll(/var\(--([\w-]+)/g)].map((m) => m[1]!);
  expect(used.length).toBeGreaterThan(100);
  expect(used.filter((name) => !defined.has(name))).toEqual([]);
});
