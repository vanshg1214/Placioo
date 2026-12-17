import { afterEach, beforeEach, describe, expect, it, vi } from "vitest";

import { createAutosaver, type SaveStatus } from "@/lib/editor/autosave";
import { createDefaultConfig, type EditorConfig } from "@/lib/editor/schema";
import { createEditorStore } from "@/lib/editor/store";

function setup(save: (config: EditorConfig) => Promise<unknown>) {
  const store = createEditorStore(createDefaultConfig());
  const statuses: SaveStatus[] = [];
  const autosaver = createAutosaver({ store, save, onStatus: (s) => statuses.push(s), delayMs: 800 });
  const edit = (value: number) => store.getState().update((d) => void (d.render.exposure = value));
  return { store, statuses, autosaver, edit };
}

describe("autosave", () => {
  beforeEach(() => vi.useFakeTimers());
  afterEach(() => vi.useRealTimers());

  it("saves once after a burst of edits, with the latest config", async () => {
    const save = vi.fn(async () => undefined);
    const { edit, statuses } = setup(save);

    edit(1.2);
    await vi.advanceTimersByTimeAsync(300);
    edit(1.4);
    await vi.advanceTimersByTimeAsync(300);
    edit(1.6);
    expect(save).not.toHaveBeenCalled();

    await vi.advanceTimersByTimeAsync(900);
    expect(save).toHaveBeenCalledTimes(1);
    expect((save.mock.calls[0] as unknown as [EditorConfig])[0].render.exposure).toBe(1.6);
    expect(statuses.at(-1)).toBe("saved");
  });

  it("reports unsaved, then saving, then saved", async () => {
    const save = vi.fn(async () => undefined);
    const { edit, statuses } = setup(save);
    edit(2);
    await vi.advanceTimersByTimeAsync(1000);
    expect(statuses).toEqual(["unsaved", "saving", "saved"]);
  });

  it("does not lose edits made while a save is in flight", async () => {
    let release!: () => void;
    const save = vi
      .fn<(config: EditorConfig) => Promise<unknown>>()
      .mockImplementationOnce(() => new Promise<void>((resolve) => (release = resolve)))
      .mockImplementation(async () => undefined);
    const { store, edit, statuses } = setup(save);

    edit(1.5);
    await vi.advanceTimersByTimeAsync(900); // first save starts and hangs
    edit(2.5); // edited while saving
    release();
    await vi.advanceTimersByTimeAsync(2000);

    expect(save).toHaveBeenCalledTimes(2);
    expect((save.mock.calls[1] as unknown as [EditorConfig])[0].render.exposure).toBe(2.5);
    expect(store.getState().revision).toBe(store.getState().savedRevision);
    expect(statuses.at(-1)).toBe("saved");
  });

  it("never runs two saves at once", async () => {
    let active = 0;
    let maxActive = 0;
    const save = vi.fn(async () => {
      active += 1;
      maxActive = Math.max(maxActive, active);
      await new Promise((resolve) => setTimeout(resolve, 500));
      active -= 1;
    });
    const { edit, autosaver } = setup(save);

    edit(1.3);
    const first = autosaver.flush();
    edit(1.7);
    const second = autosaver.flush();
    await vi.advanceTimersByTimeAsync(3000);
    await Promise.all([first, second]);

    expect(maxActive).toBe(1);
  });

  it("reports errors and keeps the changes unsaved so a retry succeeds", async () => {
    const save = vi
      .fn<(config: EditorConfig) => Promise<unknown>>()
      .mockRejectedValueOnce(new Error("offline"))
      .mockResolvedValue(undefined);
    const { store, edit, statuses, autosaver } = setup(save);

    edit(1.8);
    await vi.advanceTimersByTimeAsync(1000);
    expect(statuses.at(-1)).toBe("error");
    expect(store.getState().revision).not.toBe(store.getState().savedRevision);

    await autosaver.flush();
    expect(statuses.at(-1)).toBe("saved");
    expect(store.getState().revision).toBe(store.getState().savedRevision);
  });

  it("flush saves right away and skips when nothing changed", async () => {
    const save = vi.fn(async () => undefined);
    const { edit, autosaver } = setup(save);

    await autosaver.flush();
    expect(save).not.toHaveBeenCalled();

    edit(2.2);
    await autosaver.flush();
    expect(save).toHaveBeenCalledTimes(1);
  });

  it("stops saving after dispose", async () => {
    const save = vi.fn(async () => undefined);
    const { edit, autosaver } = setup(save);
    edit(1.9);
    autosaver.dispose();
    await vi.advanceTimersByTimeAsync(5000);
    expect(save).not.toHaveBeenCalled();
  });
});
