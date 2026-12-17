import { AppError } from "@/lib/errors";
import { getBrowserSupabase } from "@/lib/supabase/browser";
import { toAppError } from "@/lib/supabase/errors";
import type { Category } from "@/types/domain";
import type { CategoryRepository } from "../types";

interface CategoryRow {
  id: string;
  project_id: string;
  name: string;
  sort_order: number;
}

const COLUMNS = "id,project_id,name,sort_order";

const DUPLICATE_MESSAGE = "A category with that name already exists in this project.";

function toCategory(row: CategoryRow): Category {
  return { id: row.id, projectId: row.project_id, name: row.name, sortOrder: row.sort_order };
}

/** Unique-violation on (project, lower(name)) gets a specific message. */
function mapError(error: unknown): AppError {
  const mapped = toAppError(error);
  return mapped.code === "conflict" ? new AppError("conflict", DUPLICATE_MESSAGE, { cause: error }) : mapped;
}

export function createSupabaseCategories(): CategoryRepository {
  const supabase = getBrowserSupabase();

  return {
    async list(projectId) {
      const { data, error } = await supabase
        .from("categories")
        .select(COLUMNS)
        .eq("project_id", projectId)
        .order("sort_order", { ascending: true })
        .order("name", { ascending: true })
        .returns<CategoryRow[]>();
      if (error) throw toAppError(error);
      return data.map(toCategory);
    },

    async create(projectId, name) {
      const { data: last, error: lastError } = await supabase
        .from("categories")
        .select("sort_order")
        .eq("project_id", projectId)
        .order("sort_order", { ascending: false })
        .limit(1)
        .maybeSingle<{ sort_order: number }>();
      if (lastError) throw toAppError(lastError);

      const { data, error } = await supabase
        .from("categories")
        .insert({ project_id: projectId, name, sort_order: (last?.sort_order ?? -1) + 1 })
        .select(COLUMNS)
        .single<CategoryRow>();
      if (error) throw mapError(error);
      return toCategory(data);
    },

    async rename(id, name) {
      const { data, error } = await supabase
        .from("categories")
        .update({ name })
        .eq("id", id)
        .select(COLUMNS)
        .single<CategoryRow>();
      if (error) throw mapError(error);
      return toCategory(data);
    },

    async remove(id) {
      const { error } = await supabase.from("categories").delete().eq("id", id);
      if (error) throw toAppError(error);
    },
  };
}
