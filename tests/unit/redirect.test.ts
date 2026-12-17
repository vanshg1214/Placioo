import { describe, expect, it } from "vitest";

import { safeRedirectPath } from "@/lib/utils/redirect";

describe("safeRedirectPath", () => {
  const fallback = "/overview";

  it("allows same-origin relative paths", () => {
    expect(safeRedirectPath("/projects/123?tab=1", fallback)).toBe("/projects/123?tab=1");
  });

  it.each([
    ["absolute URL", "https://evil.example"],
    ["protocol-relative URL", "//evil.example"],
    ["backslash trick", "/\\evil.example"],
    ["no leading slash", "projects"],
    ["javascript scheme", "javascript:alert(1)"],
  ])("rejects %s", (_label, candidate) => {
    expect(safeRedirectPath(candidate, fallback)).toBe(fallback);
  });

  it("uses the fallback for empty input", () => {
    expect(safeRedirectPath(null, fallback)).toBe(fallback);
    expect(safeRedirectPath("", fallback)).toBe(fallback);
  });
});
