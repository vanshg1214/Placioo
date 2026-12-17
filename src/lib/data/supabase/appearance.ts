import { AppError } from "@/lib/errors";
import { CONFIG_VERSION, parseEditorConfig, parseLook, type EditorConfig, type Look } from "@/lib/editor/schema";
import { getBrowserSupabase } from "@/lib/supabase/browser";
import { toAppError } from "@/lib/supabase/errors";
import { copyName } from "@/lib/utils/names";
import type { AppearanceRepository, LookPreset, LookPresetRepository } from "../types";

interface AppearanceRow {
  product_id: string;
  configuration: unknown;
  updated_at: string;
}

export function createSupabaseAppearances(): AppearanceRepository {
  const supabase = getBrowserSupabase();

  return {
    async get(productId) {
      const { data, error } = await supabase
        .from("appearance_configs")
        .select("product_id,configuration,updated_at")
        .eq("product_id", productId)
        .maybeSingle<AppearanceRow>();
      if (error) throw toAppError(error);
      // Re-validate on read: stored data may predate the current schema.
      return data
        ? { productId, config: parseEditorConfig(data.configuration), updatedAt: data.updated_at }
        : null;
    },

    async save(productId, config: EditorConfig) {
      const validated = parseEditorConfig(config);

      // The composite foreign key needs the product's project id.
      const { data: product, error: productError } = await supabase
        .from("products")
        .select("project_id")
        .eq("id", productId)
        .maybeSingle<{ project_id: string }>();
      if (productError) throw toAppError(productError);
      if (!product) throw new AppError("not_found", "This product no longer exists.");

      const { data, error } = await supabase
        .from("appearance_configs")
        .upsert(
          {
            project_id: product.project_id,
            product_id: productId,
            configuration: validated,
            schema_version: CONFIG_VERSION,
          },
          { onConflict: "product_id" },
        )
        .select("product_id,configuration,updated_at")
        .single<AppearanceRow>();
      if (error) throw toAppError(error);
      return { productId, config: parseEditorConfig(data.configuration), updatedAt: data.updated_at };
    },

    async clear(productId) {
      const { error } = await supabase.from("appearance_configs").delete().eq("product_id", productId);
      if (error) throw toAppError(error);
    },
  };
}

interface PresetRow {
  id: string;
  project_id: string;
  name: string;
  configuration: unknown;
  created_at: string;
}

const COLUMNS = "id,project_id,name,configuration,created_at";
const DUPLICATE_MESSAGE = "A preset with that name already exists in this project.";

function toPreset(row: PresetRow): LookPreset {
  return {
    id: row.id,
    projectId: row.project_id,
    name: row.name,
    look: parseLook(row.configuration),
    createdAt: row.created_at,
  };
}

function mapError(error: unknown): AppError {
  const mapped = toAppError(error);
  return mapped.code === "conflict" ? new AppError("conflict", DUPLICATE_MESSAGE, { cause: error }) : mapped;
}

export function createSupabaseLookPresets(): LookPresetRepository {
  const supabase = getBrowserSupabase();

  async function fetchOne(id: string): Promise<PresetRow> {
    const { data, error } = await supabase.from("look_presets").select(COLUMNS).eq("id", id).maybeSingle<PresetRow>();
    if (error) throw toAppError(error);
    if (!data) throw new AppError("not_found", "This preset no longer exists.");
    return data;
  }

  async function insert(projectId: string, name: string, look: Look): Promise<LookPreset> {
    const { data, error } = await supabase
      .from("look_presets")
      .insert({ project_id: projectId, name, configuration: parseLook(look) })
      .select(COLUMNS)
      .single<PresetRow>();
    if (error) throw mapError(error);
    return toPreset(data);
  }

  return {
    async list(projectId) {
      const { data, error } = await supabase
        .from("look_presets")
        .select(COLUMNS)
        .eq("project_id", projectId)
        .order("created_at", { ascending: true })
        .returns<PresetRow[]>();
      if (error) throw toAppError(error);
      return data.map(toPreset);
    },

    create: insert,

    async rename(id, name) {
      const { data, error } = await supabase
        .from("look_presets")
        .update({ name })
        .eq("id", id)
        .select(COLUMNS)
        .single<PresetRow>();
      if (error) throw mapError(error);
      return toPreset(data);
    },

    async duplicate(id) {
      const source = await fetchOne(id);
      const { data, error } = await supabase
        .from("look_presets")
        .select("name")
        .eq("project_id", source.project_id)
        .returns<Array<{ name: string }>>();
      if (error) throw toAppError(error);
      return insert(source.project_id, copyName(source.name, data.map((row) => row.name)), parseLook(source.configuration));
    },

    async remove(id) {
      const { error } = await supabase.from("look_presets").delete().eq("id", id);
      if (error) throw toAppError(error);
    },
  };
}
