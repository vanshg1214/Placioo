import type { DashboardStats, Project } from "@/types/domain";

/** Pure derivation of dashboard numbers from the project list. */
export function computeDashboardStats(projects: readonly Project[]): DashboardStats {
  return projects.reduce<DashboardStats>(
    (stats, project) => ({
      totalProjects: stats.totalProjects + 1,
      totalModels: stats.totalModels + project.modelCount,
      publishedCatalogs: stats.publishedCatalogs + (project.status === "published" ? 1 : 0),
      draftProjects: stats.draftProjects + (project.status === "draft" ? 1 : 0),
    }),
    { totalProjects: 0, totalModels: 0, publishedCatalogs: 0, draftProjects: 0 },
  );
}
