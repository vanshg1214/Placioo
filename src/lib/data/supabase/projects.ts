import type { SupabaseClient } from "@supabase/supabase-js";

import { AppError } from "@/lib/errors";
import { getBrowserSupabase } from "@/lib/supabase/browser";
import { toAppError } from "@/lib/supabase/errors";
import type { ActivityAction, ActivityEntry, Project, ProjectStatus } from "@/types/domain";
import type { ProjectRepository } from "../types";
import { legacyBrandingPaths } from "@/lib/catalog/schema";
import { cloneCatalogDraft } from "./catalog";
import type { StorageClient } from "./storage";

/** Row shape of the `project_summaries` view (projects + derived counts). */
interface ProjectSummaryRow {
  id: string;
  user_id: string;
  brand_id: string;
  name: string;
  slug: string;
  description: string;
  thumbnail_path: string | null;
  status: ProjectStatus;
  model_count: number;
  created_at: string;
  updated_at: string;
}

interface ActivityRow {
  id: string;
  action: ActivityAction;
  project_id: string | null;
  project_name: string;
  created_at: string;
}

const SUMMARY_COLUMNS =
  "id,user_id,brand_id,name,slug,description,thumbnail_path,status,model_count,created_at,updated_at";

function toProject(row: ProjectSummaryRow, thumbnailUrl: string | null): Project {
  return {
    id: row.id,
    userId: row.user_id,
    brandId: row.brand_id,
    name: row.name,
    slug: row.slug,
    description: row.description,
    thumbnailUrl,
    status: row.status,
    modelCount: row.model_count,
    createdAt: row.created_at,
    updatedAt: row.updated_at,
  };
}

function toActivity(row: ActivityRow): ActivityEntry {
  return {
    id: row.id,
    action: row.action,
    projectId: row.project_id,
    projectName: row.project_name,
    createdAt: row.created_at,
  };
}

async function currentUserId(supabase: SupabaseClient): Promise<string> {
  const { data, error } = await supabase.auth.getSession();
  if (error) throw toAppError(error);
  if (!data.session) throw new AppError("unauthorized", "Please sign in to continue.");
  return data.session.user.id;
}

async function logActivity(
  supabase: SupabaseClient,
  action: ActivityAction,
  project: { id: string | null; name: string },
): Promise<void> {
  // Activity is a convenience feed: a logging failure must never fail the
  // user's actual operation.
  try {
    const userId = await currentUserId(supabase);
    await supabase.from("activity_log").insert({
      user_id: userId,
      project_id: project.id,
      project_name: project.name,
      action,
    });
  } catch {
    // Intentionally swallowed.
  }
}

/** Shape returned by the `duplicate_project` RPC. */
interface DuplicateResult {
  project: { id: string };
  copies: Array<{ bucket: "originals" | "derived"; from: string; to: string }>;
  /** Old product id → new product id, for re-pointing the copied catalog. */
  productMap: Record<string, string>;
}

export function createSupabaseProjects(storage: StorageClient): ProjectRepository {
  const supabase = getBrowserSupabase();

  /** Cover images live in a private bucket, so each needs a short-lived signed URL. */
  async function withCovers(rows: ProjectSummaryRow[]): Promise<Project[]> {
    const paths = rows.flatMap((row) => (row.thumbnail_path ? [row.thumbnail_path] : []));
    // A cover that can't be signed should never hide the project itself.
    const urls = await storage.signedUrls("derived", paths).catch(() => new Map<string, string>());
    return rows.map((row) => toProject(row, row.thumbnail_path ? (urls.get(row.thumbnail_path) ?? null) : null));
  }

  async function fetchSummary(id: string): Promise<Project | null> {
    const { data, error } = await supabase
      .from("project_summaries")
      .select(SUMMARY_COLUMNS)
      .eq("id", id)
      .maybeSingle<ProjectSummaryRow>();
    if (error) throw toAppError(error);
    return data ? (await withCovers([data]))[0] : null;
  }

  async function requireSummary(id: string): Promise<Project> {
    const project = await fetchSummary(id);
    if (!project) throw new AppError("not_found", "This collection no longer exists.");
    return project;
  }

  return {
    async list() {
      const { data, error } = await supabase
        .from("project_summaries")
        .select(SUMMARY_COLUMNS)
        .order("updated_at", { ascending: false })
        .returns<ProjectSummaryRow[]>();
      if (error) throw toAppError(error);
      return withCovers(data);
    },

    get: fetchSummary,

    async create({ brandId, name, description }) {
      const userId = await currentUserId(supabase);
      // `slug` is generated and de-duplicated by a database trigger.
      const { data, error } = await supabase
        .from("projects")
        .insert({ user_id: userId, brand_id: brandId, name, description })
        .select("id")
        .single<{ id: string }>();
      if (error) throw toAppError(error);

      const project = await requireSummary(data.id);
      await logActivity(supabase, "project.created", project);
      return project;
    },

    async update(id, input) {
      const previous = input.name !== undefined ? await fetchSummary(id) : null;

      const { error } = await supabase
        .from("projects")
        .update({
          ...(input.name !== undefined && { name: input.name }),
          ...(input.description !== undefined && { description: input.description }),
        })
        .eq("id", id);
      if (error) throw toAppError(error);

      const project = await requireSummary(id);
      if (previous && previous.name !== project.name) {
        await logActivity(supabase, "project.renamed", project);
      }
      return project;
    },

    async duplicate(id) {
      const { data, error } = await supabase.rpc("duplicate_project", { p_project_id: id });
      if (error) throw toAppError(error);
      const result = data as DuplicateResult;

      // The database copied the rows; copy the files they point to. If any
      // copy fails, delete the half-made duplicate so nothing dangles.
      const copied: Array<{ bucket: "originals" | "derived"; path: string }> = [];
      try {
        for (const { bucket, from, to } of result.copies) {
          await storage.copy(bucket, from, to);
          copied.push({ bucket, path: to });
        }
      } catch (copyError) {
        await supabase.from("projects").delete().eq("id", result.project.id);
        for (const bucket of ["originals", "derived"] as const) {
          const paths = copied.filter((file) => file.bucket === bucket).map((file) => file.path);
          await storage.remove(bucket, paths).catch(() => undefined);
        }
        throw toAppError(copyError);
      }

      // The catalog draft (not the live site) comes along, pointing at the copied products.
      try {
        // Logo/favicon copies belong to the new project; the helper removes them itself if saving fails.
        await cloneCatalogDraft(supabase, storage, {
          sourceProjectId: id,
          copyProjectId: result.project.id,
          productMap: result.productMap ?? {},
        });
      } catch (catalogError) {
        await supabase.from("projects").delete().eq("id", result.project.id);
        for (const bucket of ["originals", "derived"] as const) {
          const paths = copied.filter((file) => file.bucket === bucket).map((file) => file.path);
          await storage.remove(bucket, paths).catch(() => undefined);
        }
        throw toAppError(catalogError);
      }

      const project = await requireSummary(result.project.id);
      await logActivity(supabase, "project.duplicated", project);
      return project;
    },

    async remove(id) {
      const project = await requireSummary(id);

      // Child rows cascade, but files do not: remember their paths first.
      const [products, assets, images, sites, catalogs] = await Promise.all([
        supabase
          .from("products")
          .select("thumbnail_path")
          .eq("project_id", id)
          .not("thumbnail_path", "is", null)
          .returns<Array<{ thumbnail_path: string }>>(),
        supabase
          .from("model_assets")
          .select("original_path,ar_path")
          .eq("project_id", id)
          .returns<Array<{ original_path: string; ar_path: string | null }>>(),
        supabase.from("product_images").select("path").eq("project_id", id).returns<Array<{ path: string }>>(),
        supabase.from("published_sites").select("asset_paths").eq("project_id", id).returns<Array<{ asset_paths: string[] }>>(),
        supabase.from("catalog_configs").select("configuration").eq("project_id", id).returns<Array<{ configuration: unknown }>>(),
      ]);
      for (const result of [products, assets, images, sites, catalogs]) if (result.error) throw toAppError(result.error);

      const { error } = await supabase.from("projects").delete().eq("id", id);
      if (error) throw toAppError(error);

      const derived = [
        ...(products.data ?? []).map((row) => row.thumbnail_path),
        ...(assets.data ?? []).flatMap((row) => (row.ar_path ? [row.ar_path] : [])),
      ];
      const branding = (catalogs.data ?? []).flatMap((row) => legacyBrandingPaths(row.configuration));
      const originals = [
        ...(assets.data ?? []).map((row) => row.original_path),
        ...(images.data ?? []).map((row) => row.path),
        ...branding,
      ];
      const published = (sites.data ?? []).flatMap((row) => row.asset_paths ?? []);
      // Orphaned files are a storage-cost issue, not a reason to fail a delete that already succeeded.
      await Promise.all([
        storage.remove("originals", originals).catch((e) => console.error("Could not delete project files", e)),
        storage.remove("derived", derived).catch((e) => console.error("Could not delete project thumbnails", e)),
        storage.remove("published", published).catch((e) => console.error("Could not delete public site files", e)),
      ]);

      // project_id is set null by the FK on delete; the name is kept in the log.
      await logActivity(supabase, "project.deleted", { id: null, name: project.name });
    },

    async recentActivity(limit) {
      const { data, error } = await supabase
        .from("activity_log")
        .select("id,action,project_id,project_name,created_at")
        .order("created_at", { ascending: false })
        .limit(limit)
        .returns<ActivityRow[]>();
      if (error) throw toAppError(error);
      return data.map(toActivity);
    },
  };
}
