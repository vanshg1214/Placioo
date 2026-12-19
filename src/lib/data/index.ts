import { env } from "@/lib/env";
import { getBrowserSupabase } from "@/lib/supabase/browser";
import { createLocalAdmin } from "./local/admin";
import { createLocalAnalytics } from "./local/analytics";
import { createLocalAppearances, createLocalLookPresets } from "./local/appearance";
import { createLocalAr } from "./local/ar";
import { createLocalAuth } from "./local/auth";
import { createLocalBrands } from "./local/brands";
import { createLocalCatalog } from "./local/catalog";
import { createLocalPublish } from "./local/publish";
import { createLocalCategories } from "./local/categories";
import { createLocalProducts } from "./local/products";
import { createLocalProjects } from "./local/projects";
import { createSupabaseAdmin } from "./supabase/admin";
import { createSupabaseAnalytics } from "./supabase/analytics";
import { createSupabaseAppearances, createSupabaseLookPresets } from "./supabase/appearance";
import { createSupabaseAr } from "./supabase/ar";
import { createSupabaseAuth } from "./supabase/auth";
import { createSupabaseBrands } from "./supabase/brands";
import { createSupabaseCatalog } from "./supabase/catalog";
import { createSupabasePublish } from "./supabase/publish";
import { createSupabaseCategories } from "./supabase/categories";
import { createSupabaseProducts } from "./supabase/products";
import { createSupabaseProjects } from "./supabase/projects";
import { createSupabaseStorageClient } from "./supabase/storage";
import type { DataBackend } from "./types";

let backend: DataBackend | undefined;

function createSupabaseBackend(): DataBackend {
  const storage = createSupabaseStorageClient(getBrowserSupabase());
  return {
    kind: "supabase",
    auth: createSupabaseAuth(),
    brands: createSupabaseBrands(),
    projects: createSupabaseProjects(storage),
    products: createSupabaseProducts(storage),
    categories: createSupabaseCategories(),
    appearances: createSupabaseAppearances(),
    lookPresets: createSupabaseLookPresets(),
    ar: createSupabaseAr(storage),
    catalog: createSupabaseCatalog(),
    publish: createSupabasePublish(storage),
    analytics: createSupabaseAnalytics(),
    admin: createSupabaseAdmin(),
  };
}

function createLocalBackend(): DataBackend {
  return {
    kind: "local",
    auth: createLocalAuth(),
    brands: createLocalBrands(),
    projects: createLocalProjects(),
    products: createLocalProducts(),
    categories: createLocalCategories(),
    appearances: createLocalAppearances(),
    lookPresets: createLocalLookPresets(),
    ar: createLocalAr(),
    catalog: createLocalCatalog(),
    publish: createLocalPublish(),
    analytics: createLocalAnalytics(),
    admin: createLocalAdmin(),
  };
}

/**
 * Returns the active data backend (browser only).
 * This is the ONLY place that knows which implementation is in use.
 */
export function getBackend(): DataBackend {
  backend ??= env.backend === "supabase" ? createSupabaseBackend() : createLocalBackend();
  return backend;
}

export type {
  AdminRepository,
  AppearanceRepository,
  ArRepository,
  AuthService,
  CatalogRepository,
  PublishedSite,
  PublishRepository,
  SlugStatus,
  UsdzConverter,
  StagedProduct,
  CategoryRepository,
  DataBackend,
  LookPreset,
  LookPresetRepository,
  ModelUpload,
  StoredAppearance,
  ProductRepository,
  ProjectRepository,
  UploadProgress,
} from "./types";
