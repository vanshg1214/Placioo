import { describe, expect, it } from "vitest";

import { arConfigOf } from "@/components/share/public/shared-viewer";
import { arModes } from "@/lib/ar/schema";
import type { SharedProduct } from "@/lib/catalog/snapshot";

const product = (modes: string) => ({ ar: { modes, scale: "fixed", placement: "floor" } }) as unknown as SharedProduct;

describe("AR on shared pages", () => {
  it("keeps Android AR for links published with any Android mode", () => {
    for (const modes of ["webxr quick-look", "webxr scene-viewer quick-look", "scene-viewer quick-look", "webxr"]) {
      expect(arModes(arConfigOf(product(modes)))).toContain("webxr");
    }
  });

  it("keeps iPhone-only links iPhone-only", () => {
    expect(arModes(arConfigOf(product("quick-look")))).toBe("quick-look");
  });
});
