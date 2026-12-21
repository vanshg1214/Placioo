import { describe, expect, it } from "vitest";

import { isReachableByApps, sceneViewerCanRead } from "@/lib/ar/scene-viewer";
import { arModes, DEFAULT_AR_CONFIG } from "@/lib/ar/schema";
import { buildGlb } from "@/lib/models/glb";

const glb = (extensionsUsed?: string[]) => buildGlb({ asset: { version: "2.0" }, extensionsUsed }, null);

describe("choosing Android AR", () => {
  it("prefers Scene Viewer, and the browser for files it can't open", () => {
    expect(arModes(DEFAULT_AR_CONFIG)).toBe("scene-viewer webxr quick-look");
    expect(arModes(DEFAULT_AR_CONFIG, false)).toBe("webxr scene-viewer quick-look");
  });

  it("accepts plain and Draco files, rejects compression Scene Viewer may not read", () => {
    expect(sceneViewerCanRead(glb())).toBe(true);
    expect(sceneViewerCanRead(glb(["KHR_draco_mesh_compression"]))).toBe(true);
    for (const name of ["EXT_meshopt_compression", "KHR_texture_basisu", "EXT_texture_webp"]) {
      expect(sceneViewerCanRead(glb([name]))).toBe(false);
    }
    expect(sceneViewerCanRead(new Uint8Array(4))).toBe(false);
    expect(sceneViewerCanRead(new Uint8Array(64))).toBe(false);
  });

  it("knows which addresses another app can download", () => {
    expect(isReachableByApps("https://example.com/model.glb?token=1")).toBe(true);
    expect(isReachableByApps("blob:https://example.com/1")).toBe(false);
    expect(isReachableByApps("https://localhost:3123/model.glb")).toBe(false);
    expect(isReachableByApps("/model.glb")).toBe(false);
  });
});
