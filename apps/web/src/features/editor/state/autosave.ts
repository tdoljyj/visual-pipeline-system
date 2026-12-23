import type { DesignDocument } from "@whimview/design-model";
import type { LoadResult, SaveResult } from "./request.ts";

/**
 * saving 包括等着存；failed 会自己重试；signedOut、rejected 要用户处理后再存；
 * conflict、gone 不能再存，存了会盖掉别处的改动或者根本没地方存。
 */
export type SaveStatus =
  "saved" | "saving" | "failed" | "signedOut" | "rejected" | "conflict" | "gone";

const DELAY = 1000;
const RETRY_MAX = 30_000;

/** 按内容比较，不管字段顺序：数据库存取会打乱顺序。 */
function same(a: unknown, b: unknown): boolean {
  if (a === b) return true;
  if (typeof a !== "object" || typeof b !== "object" || !a || !b) return false;
  const keys = Object.keys(a);
  return (
    Array.isArray(a) === Array.isArray(b) &&
    keys.length === Object.keys(b).length &&
    keys.every((k) => k in b && same(a[k as keyof typeof a], b[k as keyof typeof b]))
  );
}

/** 自动保存：同一时间只有一个请求，期间的改动合并到下一次。 */
export class Autosave {
  status: SaveStatus = "saved";
  #pending: DesignDocument | null = null;
  #running: Promise<void> | null = null;
  #timer: ReturnType<typeof setTimeout> | undefined;
  #failures = 0;
  /** 上次没收到回音的那一稿，其实可能已经存上了。 */
  #unsure: DesignDocument | null = null;
  /** 上次存好或取回的编号，0 是还没存过。 */
  revision: number;
  readonly #save: (revision: number, doc: DesignDocument) => Promise<SaveResult>;
  readonly #load: () => Promise<LoadResult>;
  readonly #onChange: () => void;

  constructor(options: {
    revision: number;
    save: (revision: number, doc: DesignDocument) => Promise<SaveResult>;
    load: () => Promise<LoadResult>;
    onChange: () => void;
  }) {
    this.revision = options.revision;
    this.#save = options.save;
    this.#load = options.load;
    this.#onChange = options.onChange;
  }

  update(doc: DesignDocument) {
    if (this.#stopped) return;
    this.#pending = doc;
    // 失败后正等着重试，就等那一次，不因为又改了而加快。
    if (this.status === "failed") return;
    this.#setStatus("saving");
    this.#schedule(DELAY);
  }

  /** 马上存。 */
  flush(): Promise<void> {
    if (this.#running) return this.#running;
    clearTimeout(this.#timer);
    this.#timer = undefined;
    const doc = this.#pending;
    if (!doc || this.#stopped) return Promise.resolve();
    this.#pending = null;
    this.#setStatus("saving");
    this.#running = this.#send(doc).finally(() => {
      this.#running = null;
      if (this.#pending && this.status === "saving") this.#schedule(DELAY);
    });
    return this.#running;
  }

  /** 存完再走；存不上返回 false。 */
  async settle(): Promise<boolean> {
    do await this.flush();
    while (this.status === "saving");
    return this.status === "saved";
  }

  /**
   * 别处（比如用户的 Agent）改过就取回来。只在本地都存好时换；
   * 取的过程中用户动了手就作罢，由下次保存去发现冲突。
   */
  async refresh(options: {
    latest: () => Promise<number | null>;
    busy: () => boolean;
    replace: (doc: DesignDocument) => void;
  }): Promise<void> {
    const idle = () => this.status === "saved" && !this.#running && !options.busy();
    if (!idle()) return;
    const latest = await options.latest();
    if (latest === null || latest <= this.revision || !idle()) return;
    const now = await this.#load();
    if (!now.ok || !now.document || now.revision <= this.revision || !idle()) return;
    this.revision = now.revision;
    options.replace(now.document);
    this.#onChange();
  }

  get #stopped() {
    return this.status === "conflict" || this.status === "gone";
  }

  #schedule(delay: number) {
    if (this.#running) return;
    this.#timer ??= setTimeout(() => void this.flush(), delay);
  }

  async #send(doc: DesignDocument) {
    let result = await this.#save(this.revision, doc);
    if (!result.ok && result.error === "conflict" && this.#unsure) {
      const now = await this.#load();
      if (now.ok && now.revision === this.revision + 1 && same(now.document, this.#unsure)) {
        this.revision = now.revision;
        result = await this.#save(this.revision, doc);
      } else if (!now.ok) {
        result = { ok: false, error: "failed" };
      }
    }
    if (result.ok) {
      this.revision = result.revision;
      this.#failures = 0;
      this.#unsure = null;
      this.#setStatus(this.#pending ? "saving" : "saved");
      return;
    }
    this.#pending ??= doc;
    switch (result.error) {
      case "failed":
        this.#unsure ??= doc;
        this.#setStatus("failed");
        this.#timer ??= setTimeout(
          () => void this.flush(),
          Math.min(RETRY_MAX, 2000 * 2 ** this.#failures++),
        );
        return;
      case "unauthenticated":
        return this.#setStatus("signedOut");
      case "invalid_request":
        return this.#setStatus("rejected");
      case "conflict":
        return this.#setStatus("conflict");
      case "forbidden":
      case "not_found":
        return this.#setStatus("gone");
    }
  }

  #setStatus(status: SaveStatus) {
    if (this.status === status) return;
    this.status = status;
    this.#onChange();
  }
}
