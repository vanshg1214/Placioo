import { describe, expect, it } from "vitest";

import { BUILTIN_LOOKS, instantiateLook } from "@/lib/editor/presets";
import {
  createDefaultConfig,
  lookOf,
  parseEditorConfig,
  parseLook,
  type EditorConfig,
} from "@/lib/editor/schema";
import { createEditorStore } from "@/lib/editor/store";

describe("editor config schema", () => {
  it("gives a new product a key light and sensible defaults", () => {
    const config = createDefaultConfig();
    expect(config.version).toBe(1);
    expect(config.lights).toHaveLength(1);
    expect(config.lights[0].type).toBe("directional");
    expect(config.render).toEqual({ exposure: 1, toneMapping: "neutral" });
    expect(config.camera.position).toBeNull();
    expect(config.transform.scale).toBe(1);
  });

  it("round-trips through JSON exactly", () => {
    const config = createDefaultConfig();
    config.materials = { "0:Body": { baseColor: "#ff0000", roughness: 0.2, visible: false } };
    config.camera = { fov: 55, position: [1, 2, 3], target: [0, 0.5, 0] };
    config.transform = { position: [0.1, 0, -0.2], rotation: [0, 45, 0], scale: 1.5 };
    config.environment = { preset: "sunset", intensity: 2, rotation: 90 };

    expect(parseEditorConfig(JSON.parse(JSON.stringify(config)))).toEqual(config);
  });

  it("falls back to defaults for garbage input and never throws", () => {
    for (const input of [null, undefined, 42, "x", [], { lights: "nope", render: 5 }]) {
      expect(() => parseEditorConfig(input)).not.toThrow();
    }
    expect(parseEditorConfig(null).lights).toHaveLength(1);
  });

  it("repairs individual bad fields while keeping good ones", () => {
    const config = parseEditorConfig({
      render: { exposure: 99, toneMapping: "aces" },
      environment: { preset: "not-a-preset", intensity: 2, rotation: 10 },
      camera: { fov: 55, position: "bad", target: null },
      transform: { scale: -3 },
    });
    expect(config.render.toneMapping).toBe("aces"); // valid sibling kept
    expect(config.render.exposure).toBe(1); // out of range -> default
    expect(config.environment.preset).toBe("neutral");
    expect(config.environment.intensity).toBe(2);
    expect(config.camera.fov).toBe(55);
    expect(config.camera.position).toBeNull();
    expect(config.transform.scale).toBe(1);
  });

  it("drops invalid lights and material overrides but keeps valid ones", () => {
    const config = parseEditorConfig({
      lights: [
        { id: "a", type: "point", intensity: 10 },
        { id: "b", type: "laser", intensity: 1 },
        { type: "ambient" },
      ],
      materials: {
        ok: { roughness: 0.3 },
        empty: {},
        bad: "string",
        clamped: { opacity: 5 },
      },
    });
    expect(config.lights.map((l) => l.id)).toEqual(["a"]);
    expect(Object.keys(config.materials)).toEqual(["ok", "clamped"]);
    expect(config.materials.clamped.opacity).toBe(1); // invalid value -> property default
  });

  it("keeps an intentionally empty light list empty", () => {
    expect(parseEditorConfig({ lights: [] }).lights).toEqual([]);
  });

  it("extracts and re-validates a look", () => {
    const look = lookOf(createDefaultConfig());
    expect(Object.keys(look).sort()).toEqual(["background", "environment", "lights", "render", "shadows"]);
    expect(parseLook(look)).toEqual(look);
    expect(parseLook("junk").lights).toHaveLength(1);
  });
});

describe("built-in looks", () => {
  it("are all valid and distinct", () => {
    expect(BUILTIN_LOOKS.length).toBeGreaterThanOrEqual(5);
    expect(new Set(BUILTIN_LOOKS.map((l) => l.id)).size).toBe(BUILTIN_LOOKS.length);
    for (const preset of BUILTIN_LOOKS) {
      const instantiated = instantiateLook(preset.look);
      expect(parseLook(JSON.parse(JSON.stringify(instantiated)))).toEqual(instantiated);
    }
  });

  it("gets fresh light ids each time it is applied", () => {
    const preset = BUILTIN_LOOKS[0].look;
    const first = instantiateLook(preset).lights.map((l) => l.id);
    const second = instantiateLook(preset).lights.map((l) => l.id);
    expect(first.some((id) => second.includes(id))).toBe(false);
  });
});

describe("editor store history", () => {
  const setup = () => {
    let time = 0;
    const store = createEditorStore(createDefaultConfig(), () => time);
    return { store, tick: (ms: number) => (time += ms) };
  };
  const exposure = (config: EditorConfig) => config.render.exposure;

  it("undoes and redoes discrete edits", () => {
    const { store } = setup();
    store.getState().update((d) => void (d.render.exposure = 2));
    store.getState().update((d) => void (d.render.exposure = 3));

    store.getState().undo();
    expect(exposure(store.getState().config)).toBe(2);
    store.getState().undo();
    expect(exposure(store.getState().config)).toBe(1);
    store.getState().redo();
    expect(exposure(store.getState().config)).toBe(2);
  });

  it("merges a slider drag into one undo step", () => {
    const { store, tick } = setup();
    for (const value of [1.1, 1.2, 1.3, 1.4, 1.5]) {
      store.getState().update((d) => void (d.render.exposure = value), { coalesce: "exposure" });
      tick(50);
    }
    expect(store.getState().past).toHaveLength(1);
    store.getState().undo();
    expect(exposure(store.getState().config)).toBe(1); // back to before the drag
  });

  it("starts a new undo step after a pause or a different control", () => {
    const { store, tick } = setup();
    store.getState().update((d) => void (d.render.exposure = 1.5), { coalesce: "exposure" });
    tick(2000);
    store.getState().update((d) => void (d.render.exposure = 2), { coalesce: "exposure" });
    store.getState().update((d) => void (d.environment.intensity = 3), { coalesce: "env" });
    expect(store.getState().past).toHaveLength(3);
  });

  it("clears redo history after a new edit", () => {
    const { store } = setup();
    store.getState().update((d) => void (d.render.exposure = 2));
    store.getState().undo();
    expect(store.getState().future).toHaveLength(1);
    store.getState().update((d) => void (d.render.exposure = 3));
    expect(store.getState().future).toHaveLength(0);
  });

  it("does nothing when there is nothing to undo or redo", () => {
    const { store } = setup();
    const before = store.getState().config;
    store.getState().undo();
    store.getState().redo();
    expect(store.getState().config).toBe(before);
  });

  it("tracks unsaved changes through revisions", () => {
    const { store } = setup();
    expect(store.getState().revision).toBe(store.getState().savedRevision);

    store.getState().update((d) => void (d.render.exposure = 2));
    const { revision } = store.getState();
    expect(revision).toBeGreaterThan(store.getState().savedRevision);

    store.getState().markSaved(revision);
    expect(store.getState().revision).toBe(store.getState().savedRevision);

    store.getState().undo(); // undo is also a change that needs saving
    expect(store.getState().revision).toBeGreaterThan(store.getState().savedRevision);
  });

  it("never mutates a previous snapshot", () => {
    const { store } = setup();
    const original = store.getState().config;
    store.getState().update((d) => void (d.lights[0].intensity = 9));
    expect(original.lights[0].intensity).toBe(1.5);
  });

  it("treats applying a preset as one undoable step", () => {
    const { store } = setup();
    const before = store.getState().config;
    const preset = BUILTIN_LOOKS.find((l) => l.id === "dramatic")!;
    store.getState().replace({ ...before, ...instantiateLook(preset.look) });
    expect(store.getState().config.background.color).toBe("#14161c");

    store.getState().undo();
    expect(store.getState().config).toEqual(before);
  });
});
