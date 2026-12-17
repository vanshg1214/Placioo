import type { SupabaseClient } from "@supabase/supabase-js";

import { parseCatalogConfig } from "@/lib/catalog/schema";
import { getBrowserSupabase } from "@/lib/supabase/browser";
import { toAppError } from "@/lib/supabase/errors";
import type { CatalogRepository } from "../types";
import type { StorageClient } from "./storage";

export function createSupabaseCatalog(): CatalogRepository {
  const supabase = getBrowserSupabase();

  return {
    async getConfig(projectId) {
      const { data, error } = await supabase
        .from("catalog_configs")
        .select("configuration")
        .eq("project_id", projectId)
        .maybeSingle<{ configuration: unknown }>();
      if (error) throw toAppError(error);
      // Re-validate on read: stored data may predate the current schema.
      return data ? parseCatalogConfig(data.configuration) : null;
    },

    async saveConfig(projectId, config) {
      // `public_id` is generated once by the database and must survive every save, so only these columns are written.
      const { error } = await supabase
        .from("catalog_configs")
        .upsert({ project_id: projectId, configuration: parseCatalogConfig(config) }, { onConflict: "project_id" });
      if (error) throw toAppError(error);
    },
  };
}

/**
 * Copies a project's sharing settings to its duplicate, with products re-pointed
 * at the copies. The copy's catalogue starts switched off (it was never published).
 * Returns the storage copies made (none any more; kept for the caller's rollback contract).
 */
export async function cloneCatalogDraft(
  supabase: SupabaseClient,
  _storage: StorageClient,
  args: { sourceProjectId: string; copyProjectId: string; productMap: Record<string, string> },
): Promise<string[]> {
  const { data, error } = await supabase
    .from("catalog_configs")
    .select("configuration")
    .eq("project_id", args.sourceProjectId)
    .maybeSingle<{ configuration: unknown }>();
  if (error) throw toAppError(error);
  if (!data) return [];

  const config = parseCatalogConfig(data.configuration);
  config.hiddenProducts = config.hiddenProducts.flatMap((id) => args.productMap[id] ?? []);
  config.catalogue.productOrder = config.catalogue.productOrder.flatMap((id) => args.productMap[id] ?? []);
  config.catalogue.enabled = false;

  const { error: saveError } = await supabase
    .from("catalog_configs")
    .upsert({ project_id: args.copyProjectId, configuration: config }, { onConflict: "project_id" });
  if (saveError) throw toAppError(saveError);
  return [];
}
