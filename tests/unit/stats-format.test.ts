import { describe, expect, it } from "vitest";

import { computeDashboardStats } from "@/lib/stats";
import { formatRelativeTime, getInitials, pluralize } from "@/lib/utils/format";
import type { Project } from "@/types/domain";

function project(overrides: Partial<Project>): Project {
  return {
    id: "p",
    userId: "u",
    brandId: "b",
    name: "n",
    slug: "n",
    description: "",
    thumbnailUrl: null,
    status: "draft",
    modelCount: 0,
    createdAt: "2026-01-01T00:00:00Z",
    updatedAt: "2026-01-01T00:00:00Z",
    ...overrides,
  };
}

describe("computeDashboardStats", () => {
  it("returns zeros for no projects", () => {
    expect(computeDashboardStats([])).toEqual({
      totalProjects: 0,
      totalModels: 0,
      publishedCatalogs: 0,
      draftProjects: 0,
    });
  });

  it("aggregates counts and statuses", () => {
    const stats = computeDashboardStats([
      project({ modelCount: 3, status: "published" }),
      project({ modelCount: 2 }),
      project({}),
    ]);
    expect(stats).toEqual({
      totalProjects: 3,
      totalModels: 5,
      publishedCatalogs: 1,
      draftProjects: 2,
    });
  });
});

describe("format helpers", () => {
  const now = Date.parse("2026-06-15T12:00:00Z");

  it("describes recent times relatively", () => {
    expect(formatRelativeTime("2026-06-15T11:59:50Z", now)).toBe("just now");
    expect(formatRelativeTime("2026-06-15T10:00:00Z", now)).toBe("2 hours ago");
    expect(formatRelativeTime("2026-06-14T12:00:00Z", now)).toBe("yesterday");
  });

  it("pluralizes", () => {
    expect(pluralize(1, "model")).toBe("1 model");
    expect(pluralize(0, "model")).toBe("0 models");
  });

  it("derives initials", () => {
    expect(getInitials("Alex Morgan")).toBe("AM");
    expect(getInitials("alex")).toBe("A");
    expect(getInitials(null)).toBe("?");
  });
});
