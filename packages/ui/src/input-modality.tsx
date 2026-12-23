"use client";

import { useEffect } from "react";

/**
 * 在 <html> 上记下最近一次用的是键盘还是鼠标，样式据此决定输入框聚焦时要不要描边。
 * 不用 :focus-visible，是因为浏览器对输入框一律当作键盘聚焦。整个应用放一个就够。
 */
export function InputModality() {
  useEffect(() => {
    const root = document.documentElement;
    const onKey = (event: KeyboardEvent) => {
      if (!event.metaKey && !event.ctrlKey && !event.altKey) root.dataset["input"] = "kbd";
    };
    const onPointer = () => {
      root.dataset["input"] = "mouse";
    };
    window.addEventListener("keydown", onKey, true);
    window.addEventListener("pointerdown", onPointer, true);
    return () => {
      window.removeEventListener("keydown", onKey, true);
      window.removeEventListener("pointerdown", onPointer, true);
      delete root.dataset["input"];
    };
  }, []);
  return null;
}
