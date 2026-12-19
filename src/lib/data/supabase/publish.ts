import { RESERVED_SLUGS, validateSiteSlug } from "@/lib/catalog/slug";
import { isKitToken } from "@/lib/delivery/kit-token";
import { parseBrandCollection, parseBrandKit, parseBrandSite, parseSnapshot } from "@/lib/catalog/snapshot";
import { AppError } from "@/lib/errors";
import { publishedPaths } from "@/lib/storage/paths";
import { getBrowserSupabase } from "@/lib/supabase/browser";
import { toAppError } from "@/lib/supabase/errors";
import type { PublishRepository, PublishedSite, SlugStatus } from "../types";
import type { StorageClient } from "./storage";

interface SiteRow {
  project_id: string;
  slug: string;
  is_published: boolean;
  version: number;
  published_at: string;
  asset_paths: string[];
  taken_down_at: string | null;
  taken_down_reason: string | null;
}

const SITE_COLUMNS = "project_id,slug,is_published,version,published_at,asset_paths,taken_down_at,taken_down_reason";

const toSite = (row: SiteRow): PublishedSite => ({
  projectId: row.project_id,
  slug: row.slug,
  isPublished: row.is_published,
  version: row.version,
  publishedAt: row.published_at,
  takenDownAt: row.taken_down_at,
  takenDownReason: row.taken_down_reason,
});

const extensionOf = (path: string, fallback: string) => path.split(".").pop() ?? fallback;

export function createSupabasePublish(storage: StorageClient): PublishRepository {
  const supabase = getBrowserSupabase();

  async function currentUserId(): Promise<string> {
    const { data, error } = await supabase.auth.getSession();
    if (error) throw toAppError(error);
    if (!data.session) throw new AppError("unauthorized", "Please sign in to continue.");
    return data.session.user.id;
  }

  async function fetchSite(projectId: string): Promise<SiteRow | null> {
    const { data, error } = await supabase
      .from("published_sites")
      .select(SITE_COLUMNS)
      .eq("project_id", projectId)
      .maybeSingle<SiteRow>();
    if (error) throw toAppError(error);
    return data;
  }

  /** The project's random public-folder name (created with its first saved catalog draft). */
  async function publicIdOf(projectId: string): Promise<string> {
    const { data, error } = await supabase
      .from("catalog_configs")
      .select("public_id")
      .eq("project_id", projectId)
      .maybeSingle<{ public_id: string }>();
    if (error) throw toAppError(error);
    if (!data) throw new AppError("not_found", "Sharing isn't set up for this project yet.");
    return data.public_id;
  }

  async function removePublic(paths: readonly string[]): Promise<void> {
    if (paths.length === 0) return;
    try {
      await storage.remove("published", paths);
    } catch (error) {
      // Orphaned public files are a cost problem, never a reason to fail the user's action.
      console.error(`Could not delete ${paths.length} public file(s)`, error);
    }
  }

  async function setProjectStatus(projectId: string, status: "draft" | "published"): Promise<void> {
    const { error } = await supabase.from("projects").update({ status }).eq("id", projectId);
    if (error) throw toAppError(error);
  }

  return {
    async getSite(projectId) {
      const row = await fetchSite(projectId);
      return row ? toSite(row) : null;
    },

    async checkSlug(slug, projectId): Promise<SlugStatus> {
      if (validateSiteSlug(slug)) return RESERVED_SLUGS.includes(slug) ? "reserved" : "invalid";
      // A collection's address is unique within its brand.
      const { data, error } = await supabase.rpc("is_collection_slug_available", { p_slug: slug, p_project_id: projectId });
      if (error) throw toAppError(error);
      return data === true ? "available" : "taken";
    },

    async brandProductSlugs(projectId) {
      const { data: project, error: projectError } = await supabase
        .from("projects")
        .select("brand_id")
        .eq("id", projectId)
        .maybeSingle<{ brand_id: string }>();
      if (projectError) throw toAppError(projectError);
      if (!project) throw new AppError("not_found", "This collection no longer exists.");

      const { data, error } = await supabase
        .from("published_sites")
        .select("snapshot")
        .eq("brand_id", project.brand_id)
        .eq("is_published", true)
        .neq("project_id", projectId)
        .returns<Array<{ snapshot: unknown }>>();
      if (error) throw toAppError(error);
      return data.flatMap((row) => {
        const snapshot = parseSnapshot(row.snapshot);
        return snapshot ? snapshot.products.map((product) => ({ slug: product.slug, collection: snapshot.site.name })) : [];
      });
    },

    async stageProduct(projectId, version, productId) {
      const publicId = await publicIdOf(projectId);

      const [asset, product] = await Promise.all([
        supabase.from("model_assets").select("ar_path,ar_info").eq("product_id", productId).maybeSingle<{ ar_path: string | null; ar_info: { fileSize?: number } | null }>(),
        supabase.from("products").select("name,thumbnail_path").eq("id", productId).maybeSingle<{ name: string; thumbnail_path: string | null }>(),
      ]);
      for (const result of [asset, product]) if (result.error) throw toAppError(result.error);
      if (!asset.data?.ar_path) {
        throw new AppError("conflict", `“${product.data?.name ?? "A product"}” has no AR-ready model yet. Generate it first.`);
      }

      const paths: string[] = [];
      const copy = async (from: { bucket: "originals" | "derived"; path: string }, to: string): Promise<string> => {
        await storage.copyAcross(from, { bucket: "published", path: to });
        paths.push(to);
        return storage.publicUrl("published", to);
      };

      try {
        const modelUrl = await copy({ bucket: "derived", path: asset.data.ar_path }, publishedPaths.model(publicId, version, productId));
        const posterUrl = product.data?.thumbnail_path
          ? await copy(
              { bucket: "derived", path: product.data.thumbnail_path },
              publishedPaths.poster(publicId, version, productId, extensionOf(product.data.thumbnail_path, "webp")),
            )
          : null;

        return { modelUrl, modelBytes: asset.data.ar_info?.fileSize ?? 0, posterUrl, paths };
      } catch (error) {
        await removePublic(paths); // don't leave this product's partial copy behind
        throw toAppError(error);
      }
    },

    async stageUsdz(projectId, version, productId, convert) {
      const publicId = await publicIdOf(projectId);
      const { data, error } = await supabase
        .from("model_assets")
        .select("ar_path")
        .eq("product_id", productId)
        .maybeSingle<{ ar_path: string | null }>();
      if (error) throw toAppError(error);
      if (!data?.ar_path) throw new AppError("conflict", "This product has no AR-ready model yet.");

      const response = await fetch(await storage.signedUrl("derived", data.ar_path));
      if (!response.ok) throw new AppError("storage", "Couldn't read the AR-ready model.");
      const usdz = await convert(new Uint8Array(await response.arrayBuffer()));

      const path = publishedPaths.usdz(publicId, version, productId);
      await storage.upload("published", path, new Blob([usdz as BlobPart], { type: "model/vnd.usdz+zip" }), {
        contentType: "model/vnd.usdz+zip",
        upsert: true,
      });
      return { url: storage.publicUrl("published", path), path };
    },

    async commit(projectId, { slug, snapshot, assetPaths, version }) {
      const userId = await currentUserId();
      const previous = await fetchSite(projectId);
      const { data: project, error: projectError } = await supabase
        .from("projects")
        .select("brand_id")
        .eq("id", projectId)
        .single<{ brand_id: string }>();
      if (projectError) throw toAppError(projectError);

      const { data, error } = await supabase
        .from("published_sites")
        .upsert(
          {
            project_id: projectId,
            user_id: userId,
            brand_id: project.brand_id,
            slug,
            is_published: true,
            snapshot,
            asset_paths: assetPaths,
            version,
            published_at: new Date().toISOString(),
          },
          { onConflict: "project_id" },
        )
        .select(SITE_COLUMNS)
        .single<SiteRow>();

      if (error) {
        // Two people publishing the same address at once: the database's unique rule decides.
        if (error.code === "23505") {
          throw new AppError("conflict", "Another collection of this brand just took that address. Please try again.", { cause: error });
        }
        throw toAppError(error);
      }

      await setProjectStatus(projectId, "published");
      // The new version is live; the previous version's files are no longer needed.
      await removePublic((previous?.asset_paths ?? []).filter((path) => !assetPaths.includes(path)));
      return toSite(data);
    },

    async discard(paths) {
      await removePublic(paths);
    },

    async unpublish(projectId) {
      const site = await fetchSite(projectId);
      if (!site) throw new AppError("not_found", "This collection has no links.");

      // The row is kept (it reserves the address for this project) but serves nothing.
      const { error } = await supabase
        .from("published_sites")
        .update({ is_published: false, snapshot: {}, asset_paths: [] })
        .eq("project_id", projectId);
      if (error) throw toAppError(error);

      await setProjectStatus(projectId, "draft");
      await removePublic(site.asset_paths);
    },

    async getBrandProduct(brandSlug, productSlug) {
      const { data, error } = await supabase.rpc("get_brand_product", { p_brand: brandSlug, p_product: productSlug });
      if (error) throw toAppError(error);
      return parseBrandCollection(data);
    },

    async getBrandCollection(brandSlug, collectionSlug) {
      const { data, error } = await supabase.rpc("get_brand_collection", { p_brand: brandSlug, p_collection: collectionSlug });
      if (error) throw toAppError(error);
      return parseBrandCollection(data);
    },

    async getBrandSite(brandSlug) {
      const { data, error } = await supabase.rpc("get_brand_site", { p_brand: brandSlug });
      if (error) throw toAppError(error);
      return parseBrandSite(data);
    },

    async getBrandKit(token) {
      if (!isKitToken(token)) return null;
      const { data, error } = await supabase.rpc("get_brand_kit", { p_token: token });
      if (error) throw toAppError(error);
      return parseBrandKit(data);
    },
  };
}
