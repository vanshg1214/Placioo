import { describe, expect, it } from "vitest";

import { buildArChecklist, summariseChecklist, type ChecklistInput } from "@/lib/ar/checklist";
import { describeArSupport, detectDevice } from "@/lib/ar/device";
import { arModes, DEFAULT_AR_CONFIG, parseArConfig } from "@/lib/ar/schema";
import { arSourceHash } from "@/lib/ar/source-hash";
import { createDefaultConfig } from "@/lib/editor/schema";
import type { ArModelInfo, ModelStats } from "@/types/domain";

const IPHONE = "Mozilla/5.0 (iPhone; CPU iPhone OS 17_4 like Mac OS X) AppleWebKit/605.1.15 (KHTML, like Gecko) Version/17.4 Mobile/15E148 Safari/604.1";
const ANDROID = "Mozilla/5.0 (Linux; Android 14; Pixel 8) AppleWebKit/537.36 (KHTML, like Gecko) Chrome/124.0.0.0 Mobile Safari/537.36";
const DESKTOP = "Mozilla/5.0 (Windows NT 10.0; Win64; x64) AppleWebKit/537.36 (KHTML, like Gecko) Chrome/124.0.0.0 Safari/537.36";

describe("AR settings", () => {
  it("defaults to true size on the floor with every platform on", () => {
    expect(DEFAULT_AR_CONFIG).toEqual({ scale: "fixed", placement: "floor", sceneViewer: true, quickLook: true });
    expect(arModes(DEFAULT_AR_CONFIG)).toBe("webxr scene-viewer quick-look");
  });

  it("repairs bad fields individually and never throws", () => {
    for (const input of [null, undefined, 3, "x", []]) expect(() => parseArConfig(input)).not.toThrow();
    const config = parseArConfig({ scale: "huge", placement: "wall", quickLook: "yes" });
    expect(config).toMatchObject({ scale: "fixed", placement: "wall", quickLook: true });
  });

  it("never allows every platform to be switched off", () => {
    const config = parseArConfig({ sceneViewer: false, quickLook: false });
    expect(arModes(config)).toBe("webxr scene-viewer quick-look");
  });

  it("lists only the enabled platforms, in priority order", () => {
    expect(arModes(parseArConfig({ sceneViewer: false }))).toBe("quick-look");
    expect(arModes(parseArConfig({ quickLook: false }))).toBe("webxr scene-viewer");
  });

  it("keeps Android on for older settings that chose WebXR alone", () => {
    expect(arModes(parseArConfig({ webxr: true, sceneViewer: false, quickLook: true }))).toBe("webxr scene-viewer quick-look");
    expect(arModes(parseArConfig({ webxr: false, sceneViewer: false, quickLook: true }))).toBe("quick-look");
  });
});

describe("source hash", () => {
  const transform = createDefaultConfig().transform;

  it("is stable for identical edits regardless of key order", async () => {
    const a = await arSourceHash(transform, { "0:A": { roughness: 0.2, metalness: 1 } }, "floor");
    const b = await arSourceHash({ ...transform }, { "0:A": { metalness: 1, roughness: 0.2 } }, "floor");
    expect(a).toBe(b);
    expect(a).toMatch(/^[0-9a-f]{64}$/);
  });

  it("changes when size or materials change", async () => {
    const base = await arSourceHash(transform, {}, "floor");
    expect(await arSourceHash({ ...transform, scale: 2 }, {}, "floor")).not.toBe(base);
    expect(await arSourceHash(transform, { "0:A": { roughness: 0.5 } }, "floor")).not.toBe(base);
    expect(await arSourceHash(transform, {}, "wall")).not.toBe(base); // only floor products are put on the floor
  });
});

describe("device detection", () => {
  it("recognises platforms", () => {
    expect(detectDevice(IPHONE).platform).toBe("ios");
    expect(detectDevice(ANDROID).platform).toBe("android");
    expect(detectDevice(DESKTOP).platform).toBe("desktop");
  });

  it("treats an iPad that pretends to be a Mac as iOS", () => {
    const iPadOs = "Mozilla/5.0 (Macintosh; Intel Mac OS X 10_15_7) AppleWebKit/605.1.15 (KHTML, like Gecko) Version/17.4 Safari/605.1.15";
    expect(detectDevice(iPadOs, 5).platform).toBe("ios");
    expect(detectDevice(iPadOs, 0).platform).toBe("desktop"); // a real Mac has no touch screen
  });

  it("spots in-app browsers", () => {
    expect(detectDevice(`${IPHONE} Instagram 320.0`).inAppBrowser).toBe("Instagram");
    expect(detectDevice(`${ANDROID} [FB_IAB/FB4A;FBAV/450.0]`).inAppBrowser).toBe("Facebook");
    expect(detectDevice(`${ANDROID} MicroMessenger/8.0`).inAppBrowser).toBe("WeChat");
    expect(detectDevice(IPHONE).inAppBrowser).toBeNull();
  });
});

describe("AR support messages", () => {
  const base = { arEnabled: true, hasArModel: true, canActivateAr: true };

  it("explains each situation clearly", () => {
    expect(describeArSupport({ ...base, device: detectDevice(ANDROID), arEnabled: false }).state).toBe("disabled");
    expect(describeArSupport({ ...base, device: detectDevice(ANDROID), hasArModel: false }).state).toBe("needs-model");
    expect(describeArSupport({ ...base, device: detectDevice(DESKTOP) }).state).toBe("scan");
    expect(describeArSupport({ ...base, device: detectDevice(ANDROID, 5, false) }).state).toBe("insecure");
    expect(describeArSupport({ ...base, device: detectDevice(ANDROID) }).state).toBe("ready");
  });

  it("tells in-app browser users to switch, naming the right browser", () => {
    const ios = describeArSupport({ ...base, device: detectDevice(`${IPHONE} Instagram 320.0`) });
    expect(ios.state).toBe("in-app-browser");
    expect(ios.title).toContain("Safari");
    expect(describeArSupport({ ...base, device: detectDevice(`${ANDROID} Instagram 320.0`) }).title).toContain("Chrome");
  });

  it("gives platform-specific help when AR can't start", () => {
    const ios = describeArSupport({ ...base, device: detectDevice(IPHONE), canActivateAr: false });
    const android = describeArSupport({ ...base, device: detectDevice(ANDROID), canActivateAr: false });
    expect(ios.state).toBe("unsupported");
    expect(ios.message).toContain("iOS");
    expect(android.message).toContain("ARCore");
  });

  it("waits while support is still being checked", () => {
    expect(describeArSupport({ ...base, device: detectDevice(ANDROID), canActivateAr: null }).title).toContain("Checking");
  });
});

describe("AR checklist", () => {
  const stats: ModelStats = {
    triangles: 5_000, vertices: 3_000, meshes: 1, materials: 1, textures: 2, animations: 0,
    maxTextureSize: 1024, size: [0.24, 0.21, 0.24], extensionsUsed: [],
  };
  const ar: ArModelInfo = {
    fileSize: 2_000_000, bakedAt: "2026-01-01T00:00:00Z", sourceHash: "h",
    edits: { materialsEdited: 0, partsHidden: 0, transformApplied: false }, size: [0.24, 0.21, 0.24], minY: 0,
  };
  const input: ChecklistInput = {
    stats, ar, upToDate: true, placement: "floor", originalFileSize: 2_000_000,
    origin: { protocol: "https:", hostname: "studio.example.com" },
  };
  const status = (items: ReturnType<typeof buildArChecklist>, id: string) => items.find((i) => i.id === id)?.status;

  it("passes a healthy, grounded, up-to-date product served over HTTPS", () => {
    const items = buildArChecklist(input);
    expect(items.every((i) => i.status === "pass")).toBe(true);
    expect(summariseChecklist(items)).toEqual({ fails: 0, warns: 0, ready: true });
  });

  it("fails until an AR model exists, and warns when it is stale", () => {
    expect(status(buildArChecklist({ ...input, ar: null }), "model")).toBe("fail");
    expect(status(buildArChecklist({ ...input, upToDate: false }), "model")).toBe("warn");
  });

  it("flags implausible real-world size", () => {
    const big = { ...ar, size: [200, 100, 200] as [number, number, number] };
    const tiny = { ...ar, size: [0.001, 0.001, 0.001] as [number, number, number] };
    const odd = { ...ar, size: [15, 2, 3] as [number, number, number] };
    expect(status(buildArChecklist({ ...input, ar: big }), "size")).toBe("fail");
    expect(status(buildArChecklist({ ...input, ar: tiny }), "size")).toBe("fail");
    expect(status(buildArChecklist({ ...input, ar: odd }), "size")).toBe("warn");
  });

  it("detects floating and sunken products and says how to fix it", () => {
    const floating = buildArChecklist({ ...input, ar: { ...ar, minY: 0.12 } }).find((i) => i.id === "floor")!;
    expect(floating.status).toBe("warn");
    expect(floating.detail).toContain("hover");
    expect(floating.detail).toContain("Center & ground");

    const sunk = buildArChecklist({ ...input, ar: { ...ar, minY: -0.05 } }).find((i) => i.id === "floor")!;
    expect(sunk.detail).toContain("sink");
  });

  it("skips the floor check for wall placement and before an AR model exists", () => {
    expect(status(buildArChecklist({ ...input, placement: "wall", ar: { ...ar, minY: 5 } }), "floor")).toBeUndefined();
    expect(status(buildArChecklist({ ...input, ar: null }), "floor")).toBeUndefined();
  });

  it("applies mesh, texture and download budgets", () => {
    expect(status(buildArChecklist({ ...input, stats: { ...stats, triangles: 150_000 } }), "triangles")).toBe("warn");
    expect(status(buildArChecklist({ ...input, stats: { ...stats, triangles: 900_000 } }), "triangles")).toBe("fail");
    expect(status(buildArChecklist({ ...input, stats: { ...stats, maxTextureSize: 4096 } }), "textures")).toBe("warn");
    expect(status(buildArChecklist({ ...input, stats: { ...stats, maxTextureSize: 8192 } }), "textures")).toBe("fail");
    expect(status(buildArChecklist({ ...input, ar: { ...ar, fileSize: 30_000_000 } }), "file")).toBe("warn");
    expect(status(buildArChecklist({ ...input, stats: { ...stats, maxTextureSize: null } }), "textures")).toBe("pass");
  });

  it("warns about features iPhone AR renders poorly", () => {
    const item = buildArChecklist({ ...input, stats: { ...stats, extensionsUsed: ["KHR_materials_transmission"] } }).find((i) => i.id === "iphone")!;
    expect(item.status).toBe("warn");
    expect(item.detail).toContain("glass-like transparency");
  });

  it("warns about compression Google's AR app may not open", () => {
    const item = buildArChecklist({ ...input, stats: { ...stats, extensionsUsed: ["EXT_texture_webp"] } }).find((i) => i.id === "android")!;
    expect(item.status).toBe("warn");
    expect(item.detail).toContain("WebP");
  });

  it("explains that localhost is unreachable from a phone", () => {
    const local = buildArChecklist({ ...input, origin: { protocol: "http:", hostname: "localhost" } }).find((i) => i.id === "reach")!;
    expect(local.status).toBe("warn");
    expect(local.detail).toContain("localhost");
    expect(status(buildArChecklist({ ...input, origin: { protocol: "http:", hostname: "shop.example.com" } }), "reach")).toBe("fail");
  });

  it("counts failures and warnings", () => {
    const items = buildArChecklist({ ...input, ar: null, origin: { protocol: "http:", hostname: "localhost" } });
    const summary = summariseChecklist(items);
    expect(summary.ready).toBe(false);
    expect(summary.fails).toBeGreaterThan(0);
    expect(summary.warns).toBeGreaterThan(0);
  });
});
