import { parseBrandSiteConfig, type BrandSiteConfig } from "@/lib/brand-site/schema";
import { RESERVED_SLUGS, validateSiteSlug } from "@/lib/catalog/slug";
import { AppError } from "@/lib/errors";
import { getBrowserSupabase } from "@/lib/supabase/browser";
import { toAppError } from "@/lib/supabase/errors";
import type { Brand } from "@/types/domain";
import type { BrandRepository, SlugStatus } from "../types";

interface BrandRow {
  id: string;
  user_id: string;
  name: string;
  slug: string;
  description: string;
  site_config: unknown;
  created_at: string;
  updated_at: string;
}

const COLUMNS = "id,user_id,name,slug,description,site_config,created_at,updated_at";

const toBrand = (row: BrandRow): Brand => ({
  id: row.id,
  userId: row.user_id,
  name: row.name,
  slug: row.slug,
  description: row.description,
  site: parseBrandSiteConfig(row.site_config),
  createdAt: row.created_at,
  updatedAt: row.updated_at,
});

/** The unique-address rule of the database decides races between two people taking one address. */
function brandError(error: { code?: string }): AppError {
  if (error.code === "23505") {
    return new AppError("conflict", "That address is already used by another brand. Please choose a different one.", { cause: error });
  }
  return toAppError(error);
}

export function createSupabaseBrands(): BrandRepository {
  const supabase = getBrowserSupabase();

  async function currentUserId(): Promise<string> {
    const { data, error } = await supabase.auth.getSession();
    if (error) throw toAppError(error);
    if (!data.session) throw new AppError("unauthorized", "Please sign in to continue.");
    return data.session.user.id;
  }

  return {
    async list() {
      const { data, error } = await supabase.from("brands").select(COLUMNS).order("name").returns<BrandRow[]>();
      if (error) throw toAppError(error);
      return data.map(toBrand);
    },

    async get(id) {
      const { data, error } = await supabase.from("brands").select(COLUMNS).eq("id", id).maybeSingle<BrandRow>();
      if (error) throw toAppError(error);
      return data ? toBrand(data) : null;
    },

    async create({ name, slug, description }) {
      const userId = await currentUserId();
      const { data, error } = await supabase
        .from("brands")
        .insert({ user_id: userId, name, slug, description })
        .select(COLUMNS)
        .single<BrandRow>();
      if (error) throw brandError(error);
      return toBrand(data);
    },

    async update(id, input) {
      const { data, error } = await supabase
        .from("brands")
        .update({
          ...(input.name !== undefined && { name: input.name }),
          ...(input.slug !== undefined && { slug: input.slug }),
          ...(input.description !== undefined && { description: input.description }),
        })
        .eq("id", id)
        .select(COLUMNS)
        .single<BrandRow>();
      if (error) throw brandError(error);
      return toBrand(data);
    },

    async saveSite(id, site: BrandSiteConfig) {
      const { data, error } = await supabase
        .from("brands")
        .update({ site_config: parseBrandSiteConfig(site) })
        .eq("id", id)
        .select(COLUMNS)
        .single<BrandRow>();
      if (error) throw toAppError(error);
      return toBrand(data);
    },

    async remove(id) {
      const { count, error: countError } = await supabase
        .from("projects")
        .select("id", { count: "exact", head: true })
        .eq("brand_id", id);
      if (countError) throw toAppError(countError);
      if ((count ?? 0) > 0) throw new AppError("conflict", "Delete the brand's collections first.");

      const { error } = await supabase.from("brands").delete().eq("id", id);
      if (error) throw toAppError(error);
    },

    async checkSlug(slug, brandId): Promise<SlugStatus> {
      if (validateSiteSlug(slug)) return RESERVED_SLUGS.includes(slug) ? "reserved" : "invalid";
      const { data, error } = await supabase.rpc("is_brand_slug_available", { p_slug: slug, p_brand_id: brandId ?? null });
      if (error) throw toAppError(error);
      return data === true ? "available" : "taken";
    },
  };
}
