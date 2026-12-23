"use client";

import { Button, ButtonLink } from "@whimview/ui";
import {
  ArrowLeft,
  History as HistoryIcon,
  Layers as LayersIcon,
  SlidersHorizontal,
} from "lucide-react";
import { useTranslations } from "next-intl";
import Link from "next/link";
import { useRouter } from "next/navigation";
import { type ReactNode, useEffect, useState } from "react";
import { Canvas } from "./canvas/canvas.tsx";
import { History } from "./history/history.tsx";
import { type Preview, PreviewBar } from "./history/preview-bar.tsx";
import { Inspector } from "./inspector/inspector.tsx";
import { Layers } from "./layers/layers.tsx";
import { createDocument } from "./state/actions.ts";
import { Autosave, type SaveStatus } from "./state/autosave.ts";
import { EditorContext } from "./state/context.ts";
import { loadDesign, loadRevision, saveDesign } from "./state/request.ts";
import { EditorStore } from "./state/store.ts";
import { ToolButton } from "./toolbar/tool-button.tsx";
import { Toolbar } from "./toolbar/toolbar.tsx";

interface File {
  id: string;
  workspaceId: string;
  name: string;
}
interface Session {
  store: EditorStore;
  autosave: Autosave;
}

export function Editor({ file }: { file: File }) {
  const [attempt, setAttempt] = useState(0);
  // 换 key 就是从头打开一次。
  return <Loader key={attempt} file={file} onReload={() => setAttempt(attempt + 1)} />;
}

function Loader({ file, onReload }: { file: File; onReload: () => void }) {
  const t = useTranslations("editor");
  const [session, setSession] = useState<Session | "failed" | null>(null);
  const [status, setStatus] = useState<SaveStatus>("saved");
  const [revision, setRevision] = useState(0);
  const { id, workspaceId } = file;

  useEffect(() => {
    let left = false;
    let stop: (() => void) | undefined;
    const open = async () => {
      const result = await loadDesign(workspaceId, id);
      if (left) return;
      if (!result.ok) {
        setSession("failed");
        return;
      }
      const names = { page: t("page"), artboard: t("devices.desktop") };
      const store = new EditorStore(result.document ?? createDocument(names));
      const autosave = new Autosave({
        revision: result.revision,
        save: (revision, doc) => saveDesign(workspaceId, id, revision, doc),
        load: () => loadDesign(workspaceId, id),
        onChange: () => {
          setStatus(autosave.status);
          setRevision(autosave.revision);
        },
      });
      stop = keepInSync(store, autosave, () => loadRevision(workspaceId, id));
      setRevision(result.revision);
      setSession({ store, autosave });
    };
    void open();
    return () => {
      left = true;
      stop?.();
    };
  }, [workspaceId, id, t]);

  if (session === null || session === "failed") {
    return (
      <main
        id="main"
        tabIndex={-1}
        className="flex h-dvh flex-col items-center justify-center gap-4 p-4 text-center"
      >
        <h1 className="text-md wrap-anywhere">{file.name}</h1>
        <p role="status" className="text-sm text-text-2">
          {t(session ? "loadFailed" : "loading")}
        </p>
        {session && (
          <div className="flex gap-2">
            <Button onClick={onReload}>{t("retry")}</Button>
            <ButtonLink asChild variant="secondary">
              <Link href="/">{t("back")}</Link>
            </ButtonLink>
          </div>
        )}
      </main>
    );
  }
  return <Shell file={file} {...session} status={status} revision={revision} onReload={onReload} />;
}

const REFRESH_EVERY = 3000;
/** 和样式里的 desk: 同一条线，面板从这里开始并排放。 */
const WIDE = "(min-width: 821px)";

/** 设计稿一变就排队保存，离开页面前把没存的发出去；别处改过就显示新的。 */
function keepInSync(
  store: EditorStore,
  autosave: Autosave,
  latest: () => Promise<number | null>,
): () => void {
  let doc = store.state.doc;
  const unsubscribe = store.subscribe(() => {
    if (store.state.doc === doc) return;
    doc = store.state.doc;
    autosave.update(doc);
  });
  const refresh = () =>
    autosave.refresh({
      latest,
      busy: () => store.busy,
      replace: (next) => {
        // 先记下，免得被当成用户的改动再存一遍。
        doc = next;
        store.replace(next);
      },
    });
  let timer: ReturnType<typeof setTimeout> | undefined;
  let stopped = false;
  /** 上一次查完再排下一次；页面看不见时不查。 */
  const poll = async () => {
    clearTimeout(timer);
    if (document.visibilityState === "visible") await refresh();
    clearTimeout(timer);
    if (!stopped) timer = setTimeout(() => void poll(), REFRESH_EVERY);
  };
  timer = setTimeout(() => void poll(), REFRESH_EVERY);
  const flush = () => void autosave.flush();
  const onVisibility = () => {
    if (document.visibilityState === "hidden") flush();
    else void poll();
  };
  const onBeforeUnload = (event: BeforeUnloadEvent) => {
    if (autosave.status !== "saved" && autosave.status !== "gone") event.preventDefault();
  };
  document.addEventListener("visibilitychange", onVisibility);
  window.addEventListener("pagehide", flush);
  window.addEventListener("beforeunload", onBeforeUnload);
  return () => {
    stopped = true;
    clearTimeout(timer);
    unsubscribe();
    flush();
    document.removeEventListener("visibilitychange", onVisibility);
    window.removeEventListener("pagehide", flush);
    window.removeEventListener("beforeunload", onBeforeUnload);
  };
}

interface ShellProps extends Session {
  file: File;
  status: SaveStatus;
  revision: number;
  onReload: () => void;
}

type PanelName = "layers" | "properties" | "history";

function Shell({ file, store, autosave, status, revision, onReload }: ShellProps) {
  const t = useTranslations("editor");
  const router = useRouter();
  /** 窄屏上同一时间只打开一个面板；宽屏两边都一直在，右边在属性和版本历史之间换。 */
  const [panel, setPanel] = useState<PanelName | null>(null);
  const toggle = (name: PanelName) => setPanel(panel === name ? null : name);
  /** 正在看的以前的版本。 */
  const [preview, setPreview] = useState<Preview | null>(null);

  const show = (next: Preview | null) => {
    // 画布要换成另一份内容，没改完的字先收尾。
    store.set({ editing: null });
    setPreview(next);
    // 窄屏上面板会挡住画布，选好就收起来。
    if (!window.matchMedia(WIDE).matches) setPanel(null);
  };

  const leave = async () => {
    const saved = await autosave.settle();
    if (saved || autosave.status === "gone" || window.confirm(t("leaveUnsaved"))) router.push("/");
  };

  return (
    <EditorContext value={preview?.store ?? store}>
      <div className="grid h-dvh grid-cols-1 grid-rows-[48px_minmax(0,1fr)] overflow-hidden desk:grid-cols-[232px_minmax(0,1fr)_264px]">
        <header className="flex items-center gap-1 border-b border-line bg-bg px-1 desk:border-r">
          <Link
            href="/"
            aria-label={t("back")}
            title={t("back")}
            className="inline-flex size-10 flex-none items-center justify-center rounded-sm text-text-2 hover:bg-row-hover hover:text-text"
            onClick={(event) => {
              const elsewhere = event.ctrlKey || event.metaKey || event.shiftKey || event.altKey;
              if (elsewhere || status === "saved") return;
              event.preventDefault();
              void leave();
            }}
          >
            <ArrowLeft size={18} strokeWidth={1.5} aria-hidden />
          </Link>
          <div className="min-w-0 flex-1">
            <h1 className="truncate text-sm leading-tight font-medium" title={file.name}>
              {file.name}
            </h1>
            <p role="status" className="text-xs leading-tight text-text-2">
              {t(`status.${status}`)}
            </p>
          </div>
          <ToolButton
            label={t("history.title")}
            aria-pressed={panel === "history"}
            className="size-10"
            onClick={() => {
              if (panel === "history") setPreview(null);
              toggle("history");
            }}
          >
            <HistoryIcon size={18} strokeWidth={1.5} aria-hidden />
          </ToolButton>
          <ToolButton
            label={t("layers")}
            aria-pressed={panel === "layers"}
            className="size-10 desk:hidden"
            onClick={() => toggle("layers")}
          >
            <LayersIcon size={18} strokeWidth={1.5} aria-hidden />
          </ToolButton>
          <ToolButton
            label={t("properties")}
            aria-pressed={panel === "properties"}
            className="size-10 desk:hidden"
            onClick={() => toggle("properties")}
          >
            <SlidersHorizontal size={18} strokeWidth={1.5} aria-hidden />
          </ToolButton>
        </header>

        <main
          id="main"
          tabIndex={-1}
          className="relative col-start-1 row-start-2 desk:col-start-2 desk:row-span-2 desk:row-start-1"
        >
          <Canvas />
          <div className="pointer-events-none absolute inset-x-3 top-3 flex flex-col items-center gap-2 *:pointer-events-auto">
            {preview && (
              <PreviewBar
                file={file}
                autosave={autosave}
                version={preview.version}
                onBack={() => {
                  setPreview(null);
                  document.getElementById("main")?.focus();
                }}
                onRestored={onReload}
              />
            )}
            <Problem status={status} onRetry={() => void autosave.flush()} onReload={onReload} />
          </div>
          <Toolbar />
        </main>

        <Panel label={t("layers")} open={panel === "layers"} className="desk:border-r">
          <div inert={preview !== null}>
            <Layers />
          </div>
        </Panel>
        <Panel
          label={t(panel === "history" ? "history.title" : "properties")}
          open={panel === "properties" || panel === "history"}
          className="desk:col-start-3 desk:row-span-2 desk:row-start-1 desk:border-l"
        >
          {panel === "history" ? (
            <History
              file={file}
              autosave={autosave}
              revision={revision}
              selected={preview?.version.id ?? null}
              onSelect={show}
            />
          ) : (
            <Inspector />
          )}
        </Panel>
      </div>
    </EditorContext>
  );
}

interface PanelProps {
  label: string;
  open: boolean;
  className: string;
  children: ReactNode;
}

/** 宽屏是固定的侧栏，窄屏从底下盖住半个画布。 */
function Panel({ label, open, className, children }: PanelProps) {
  return (
    <aside
      aria-label={label}
      className={`${open ? "" : "max-desk:hidden"} col-start-1 row-start-2 overflow-y-auto border-line bg-bg max-desk:z-10 max-desk:max-h-1/2 max-desk:self-end max-desk:border-t ${className}`}
    >
      {children}
    </aside>
  );
}

interface ProblemProps {
  status: SaveStatus;
  onRetry: () => void;
  onReload: () => void;
}

/** 存不上时说明原因和能做什么。 */
function Problem({ status, onRetry, onReload }: ProblemProps) {
  const t = useTranslations("editor");
  if (status === "saved" || status === "saving") return null;
  return (
    <div
      role="alert"
      className="flex w-full max-w-120 flex-wrap items-center gap-2 rounded-md border border-line bg-bg p-3 text-sm"
    >
      <p className="min-w-40 flex-1">{t(`problems.${status}`)}</p>
      {status === "signedOut" && (
        <ButtonLink asChild variant="secondary" size="sm">
          <a href="/sign-in" target="_blank" rel="noreferrer">
            {t("problems.signIn")}
          </a>
        </ButtonLink>
      )}
      {status === "conflict" ? (
        <Button size="sm" onClick={onReload}>
          {t("problems.reload")}
        </Button>
      ) : (
        status !== "gone" && (
          <Button size="sm" onClick={onRetry}>
            {t("retry")}
          </Button>
        )
      )}
    </div>
  );
}
