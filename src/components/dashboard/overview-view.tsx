"use client";

import { Box, FileEdit, FolderKanban, Globe } from "lucide-react";
import Link from "next/link";

import { PageHeader } from "@/components/layout/page-header";
import { QueryError } from "@/components/layout/query-error";
import { useAuth } from "@/components/providers/auth-provider";
import { CreateProjectButton } from "@/components/projects/create-project-button";
import { ProjectGrid, ProjectGridSkeleton } from "@/components/projects/project-grid";
import { Button } from "@/components/ui/button";
import { useDashboardStats, useProjects } from "@/hooks/use-projects";
import { ROUTES } from "@/lib/constants";
import { Onboarding } from "./onboarding";
import { RecentActivity } from "./recent-activity";
import { StatCard } from "./stat-card";

const RECENT_PROJECT_COUNT = 3;

export function OverviewView() {
  const { user } = useAuth();
  const projects = useProjects();
  const stats = useDashboardStats();

  const firstName = user?.fullName?.split(" ")[0];
  const isFirstTime = projects.isSuccess && projects.data.length === 0;

  return (
    <div className="space-y-8">
      <PageHeader
        title={firstName ? `Welcome back, ${firstName}` : "Overview"}
        description="Your projects, models and shared products at a glance."
        actions={<CreateProjectButton />}
      />

      {projects.isError ? (
        <QueryError
          error={projects.error}
          onRetry={() => projects.refetch()}
          title="Couldn't load your workspace"
        />
      ) : isFirstTime ? (
        <Onboarding hasProject={false} />
      ) : (
        <>
          <section aria-label="Statistics" className="grid grid-cols-2 gap-3 sm:gap-4 xl:grid-cols-4">
            <StatCard label="Projects" value={stats.data?.totalProjects} icon={FolderKanban} hint="All projects in your workspace" />
            <StatCard
              label="3D models"
              value={stats.data?.totalModels}
              icon={Box}
              hint="Uploaded across all projects"
            />
            <StatCard
              label="Projects with live links"
              value={stats.data?.publishedCatalogs}
              icon={Globe}
              hint="Live at a public link"
            />
            <StatCard
              label="Draft projects"
              value={stats.data?.draftProjects}
              icon={FileEdit}
              hint="Not published yet"
            />
          </section>

          <div className="grid gap-8 xl:grid-cols-[minmax(0,1fr)_22rem]">
            <section aria-labelledby="recent-projects-heading" className="space-y-4">
              <div className="flex items-center justify-between">
                <h2 id="recent-projects-heading" className="text-lg font-semibold tracking-[-0.01em]">
                  Recently modified
                </h2>
                <Button variant="ghost" size="sm" render={<Link href={ROUTES.projects} />} nativeButton={false}>
                  View all
                </Button>
              </div>
              {projects.isPending ? (
                <ProjectGridSkeleton count={RECENT_PROJECT_COUNT} />
              ) : (
                <ProjectGrid projects={projects.data.slice(0, RECENT_PROJECT_COUNT)} />
              )}
            </section>

            <RecentActivity />
          </div>
        </>
      )}
    </div>
  );
}
