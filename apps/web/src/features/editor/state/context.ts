"use client";

import { createContext, useContext, useSyncExternalStore } from "react";
import type { EditorState, EditorStore } from "./store.ts";

export const EditorContext = createContext<EditorStore | null>(null);

export function useStore(): EditorStore {
  const store = useContext(EditorContext);
  if (!store) throw new Error("要放在 EditorContext 里用");
  return store;
}

/** 只在选出来的值变了时重画，所以 select 不能每次返回新对象。 */
export function useEditor<T>(select: (state: EditorState) => T): T {
  const store = useStore();
  const get = () => select(store.state);
  return useSyncExternalStore(store.subscribe, get, get);
}
