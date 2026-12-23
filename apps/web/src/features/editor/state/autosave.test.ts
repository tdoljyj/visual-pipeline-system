import type { DesignDocument } from "@whimview/design-model";
import { afterEach, beforeEach, describe, expect, it, vi } from "vitest";
import { Autosave } from "./autosave.ts";
import type { LoadResult, SaveResult } from "./request.ts";

const doc = (name: string): DesignDocument => ({
  schemaVersion: 1,
  pages: [{ id: "p1", name, artboards: [] }],
});

const save = vi.fn<(revision: number, doc: DesignDocument) => Promise<SaveResult>>();
const load = vi.fn<() => Promise<LoadResult>>();
let autosave: Autosave;

beforeEach(() => {
  vi.useFakeTimers();
  save
    .mockReset()
    .mockImplementation((revision) => Promise.resolve({ ok: true, revision: revision + 1 }));
  load.mockReset();
  autosave = new Autosave({ revision: 3, save, load, onStatus: () => undefined });
});
afterEach(() => {
  vi.useRealTimers();
});

describe("自动保存", () => {
  it("连续改动合成一次，只存最后的", async () => {
    autosave.update(doc("a"));
    autosave.update(doc("b"));
    expect(autosave.status).toBe("saving");
    await vi.advanceTimersByTimeAsync(1000);
    expect(save.mock.calls).toEqual([[3, doc("b")]]);
    expect(autosave.status).toBe("saved");
  });

  it("存的时候又改了，等这次存完接着存", async () => {
    let finish: (result: SaveResult) => void = () => undefined;
    save.mockImplementationOnce(() => new Promise((resolve) => (finish = resolve)));
    autosave.update(doc("a"));
    await vi.advanceTimersByTimeAsync(1000);
    autosave.update(doc("b"));
    await vi.advanceTimersByTimeAsync(5000);
    expect(save).toHaveBeenCalledTimes(1);
    finish({ ok: true, revision: 4 });
    await vi.advanceTimersByTimeAsync(1000);
    expect(save.mock.lastCall).toEqual([4, doc("b")]);
    expect(autosave.status).toBe("saved");
  });

  it("失败后越等越久地重试", async () => {
    save.mockResolvedValueOnce({ ok: false, error: "failed" });
    save.mockResolvedValueOnce({ ok: false, error: "failed" });
    autosave.update(doc("a"));
    await vi.advanceTimersByTimeAsync(1000);
    expect(autosave.status).toBe("failed");
    await vi.advanceTimersByTimeAsync(2000);
    expect(save).toHaveBeenCalledTimes(2);
    await vi.advanceTimersByTimeAsync(3999);
    expect(save).toHaveBeenCalledTimes(2);
    await vi.advanceTimersByTimeAsync(1);
    expect(autosave.status).toBe("saved");
  });

  it("上次其实存上了只是没收到回音，不当成冲突", async () => {
    save.mockResolvedValueOnce({ ok: false, error: "failed" });
    save.mockResolvedValueOnce({ ok: false, error: "conflict" });
    load.mockResolvedValue({ ok: true, revision: 4, document: doc("a") });
    autosave.update(doc("a"));
    await vi.advanceTimersByTimeAsync(3000);
    expect(save.mock.lastCall).toEqual([4, doc("a")]);
    expect(autosave.status).toBe("saved");
  });

  it("别处改过就停下，不覆盖", async () => {
    save.mockResolvedValue({ ok: false, error: "conflict" });
    autosave.update(doc("a"));
    await vi.advanceTimersByTimeAsync(1000);
    autosave.update(doc("b"));
    await vi.advanceTimersByTimeAsync(60_000);
    expect(autosave.status).toBe("conflict");
    expect(save).toHaveBeenCalledTimes(1);
  });

  it("离开前存完", async () => {
    autosave.update(doc("a"));
    await expect(autosave.settle()).resolves.toBe(true);
    expect(save).toHaveBeenCalledTimes(1);
  });
});
