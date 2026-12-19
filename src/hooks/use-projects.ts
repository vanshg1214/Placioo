"use client";

import { useMutation, useQuery, useQueryClient } from "@tanstack/react-query";
import { useMemo } from "react";

import { useAuth } from "@/components/providers/auth-provider";
import { getBackend } from "@/lib/data";
import type { NewProjectInput } from "@/lib/data/types";
import type { UpdateProjectInput } from "@/lib/schemas/project";
import { computeDashboardStats } from "@/lib/stats";

const keys = {
  projects: ["projects"] as const,
  project: (id: string) => ["projects", id] as const,
  activity: ["activity"] as const,
};

function useRepo() {
  return getBackend().projects;
}

export function useProjects() {
  const repo = useRepo();
  const { status } = useAuth();
  return useQuery({
    queryKey: keys.projects,
    queryFn: () => repo.list(),
    enabled: status === "authenticated",
  });
}

export function useProject(id: string) {
  const repo = useRepo();
  const { status } = useAuth();
  return useQuery({
    queryKey: keys.project(id),
    queryFn: () => repo.get(id),
    enabled: status === "authenticated",
  });
}

export function useDashboardStats() {
  const { data: projects, ...query } = useProjects();
  const stats = useMemo(() => (projects ? computeDashboardStats(projects) : undefined), [projects]);
  return { ...query, data: stats };
}

export function useRecentActivity(limit = 8) {
  const repo = useRepo();
  const { status } = useAuth();
  return useQuery({
    queryKey: [...keys.activity, limit],
    queryFn: () => repo.recentActivity(limit),
    enabled: status === "authenticated",
  });
}

/** Invalidates every query affected by a project mutation. */
function useInvalidateProjects() {
  const queryClient = useQueryClient();
  return () =>
    Promise.all([
      queryClient.invalidateQueries({ queryKey: keys.projects }),
      queryClient.invalidateQueries({ queryKey: keys.activity }),
    ]);
}

export function useCreateProject() {
  const repo = useRepo();
  const invalidate = useInvalidateProjects();
  return useMutation({
    mutationFn: (input: NewProjectInput) => repo.create(input),
    onSuccess: invalidate,
  });
}

export function useUpdateProject() {
  const repo = useRepo();
  const invalidate = useInvalidateProjects();
  return useMutation({
    mutationFn: ({ id, input }: { id: string; input: UpdateProjectInput }) =>
      repo.update(id, input),
    onSuccess: invalidate,
  });
}

export function useDuplicateProject() {
  const repo = useRepo();
  const invalidate = useInvalidateProjects();
  return useMutation({
    mutationFn: (id: string) => repo.duplicate(id),
    onSuccess: invalidate,
  });
}

export function useDeleteProject() {
  const repo = useRepo();
  const queryClient = useQueryClient();
  return useMutation({
    mutationFn: (id: string) => repo.remove(id),
    onSuccess: (_result, id) => {
      // Drop the deleted project's detail entry instead of refetching it,
      // otherwise an open workspace would briefly flash "not found".
      queryClient.removeQueries({ queryKey: keys.project(id), exact: true });
      return Promise.all([
        queryClient.invalidateQueries({ queryKey: keys.projects, exact: true }),
        queryClient.invalidateQueries({ queryKey: keys.activity }),
      ]);
    },
  });
}
