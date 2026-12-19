import type { ProductStatRow } from "@/lib/analytics/events";
import { createDefaultBrandSite } from "@/lib/brand-site/schema";
import { SITE_SLUG_MAX, suggestSiteSlug } from "@/lib/catalog/slug";
import type { ArConfig } from "@/lib/ar/schema";
import type { CatalogConfig } from "@/lib/catalog/schema";
import type { ShareSnapshot } from "@/lib/catalog/snapshot";
import type { EditorConfig, Look } from "@/lib/editor/schema";
import type {
  AccountRole,
  AccountStatus,
  ActivityEntry,
  Brand,
  Category,
  ModelAsset,
  Product,
  Project,
} from "@/types/domain";

/**
 * Local development store (browser localStorage).
 *
 * DEV-ONLY fallback used when Supabase credentials are not configured.
 * Data lives in this browser only: it is not secure, not shared and not
 * suitable for production. Public catalog URLs work in this browser only.
 */

const STORAGE_KEY = "arcs.local.v1";

export interface LocalUserRecord {
  id: string;
  email: string;
  fullName: string | null;
  salt: string;
  passwordHash: string;
  createdAt: string;
  // Added in Phase 6; older local data lacks them (read with defaults).
  companyName?: string | null;
  role?: AccountRole;
  status?: AccountStatus;
  suspendedAt?: string | null;
  suspendedReason?: string | null;
  lastSignInAt?: string | null;
}

/** A local stand-in for the database's admin_actions log. */
export interface LocalAdminActionRecord {
  id: number;
  createdAt: string;
  adminId: string;
  targetUserId: string | null;
  action: string;
  reason: string | null;
  details: Record<string, unknown>;
}

/** Activity entries are owner-scoped so deleted-project entries never leak across users. */
export interface LocalActivityRecord extends ActivityEntry {
  userId: string;
}

/** Products keep blob keys instead of URLs; URLs are resolved when read. */
export interface LocalProductRecord extends Omit<Product, "thumbnailUrl" | "model" | "imageCount"> {
  userId: string;
  thumbnailKey: string | null;
}

export interface LocalAssetRecord extends ModelAsset {
  userId: string;
  /** Blob key of the stored GLB. */
  modelKey: string;
  /** Blob key of the generated AR file, or null. (`ar` holds its details.) */
  arKey: string | null;
}

export interface LocalImageRecord {
  id: string;
  userId: string;
  projectId: string;
  productId: string;
  key: string;
  alt: string;
  sortOrder: number;
}

export interface LocalCategoryRecord extends Category {
  userId: string;
}

export interface LocalAppearanceRecord {
  userId: string;
  projectId: string;
  productId: string;
  config: EditorConfig;
  updatedAt: string;
}

export interface LocalArConfigRecord {
  userId: string;
  projectId: string;
  productId: string;
  config: ArConfig;
  updatedAt: string;
}

export interface LocalCatalogRecord {
  userId: string;
  projectId: string;
  /** Random name of the project's folder in public storage (see storage/paths.ts). */
  publicId: string;
  config: CatalogConfig;
  updatedAt: string;
}

export interface LocalSiteRecord {
  userId: string;
  projectId: string;
  slug: string;
  isPublished: boolean;
  version: number;
  publishedAt: string;
  /** Null while unpublished. */
  snapshot: ShareSnapshot | null;
  /** Set by an admin; the site stays offline until restored. */
  takenDownAt?: string | null;
  takenDownReason?: string | null;
  /** Blob keys written for this publication, for cleanup. */
  assetKeys: string[];
}

export interface LocalLookPresetRecord {
  id: string;
  userId: string;
  projectId: string;
  name: string;
  look: Look;
  createdAt: string;
}

export type LocalStatRecord = ProductStatRow & { brandId: string };

export interface LocalDatabase {
  users: LocalUserRecord[];
  /** Id of the signed-in user, if any. */
  sessionUserId: string | null;
  brands: Brand[];
  projects: Project[];
  activity: LocalActivityRecord[];
  categories: LocalCategoryRecord[];
  products: LocalProductRecord[];
  assets: LocalAssetRecord[];
  images: LocalImageRecord[];
  appearances: LocalAppearanceRecord[];
  lookPresets: LocalLookPresetRecord[];
  arConfigs: LocalArConfigRecord[];
  catalogs: LocalCatalogRecord[];
  sites: LocalSiteRecord[];
  adminActions: LocalAdminActionRecord[];
  /** Product analytics: daily totals per brand, product and source. */
  stats: LocalStatRecord[];
}

const EMPTY_DB: LocalDatabase = {
  users: [],
  sessionUserId: null,
  brands: [],
  projects: [],
  activity: [],
  categories: [],
  products: [],
  assets: [],
  images: [],
  appearances: [],
  lookPresets: [],
  arConfigs: [],
  catalogs: [],
  sites: [],
  adminActions: [],
  stats: [],
};

function getStorage(): Storage {
  if (typeof localStorage === "undefined") {
    throw new Error("The local backend can only be used in the browser.");
  }
  return localStorage;
}

export function readDb(): LocalDatabase {
  const raw = getStorage().getItem(STORAGE_KEY);
  if (!raw) return structuredClone(EMPTY_DB);

  try {
    const db = { ...structuredClone(EMPTY_DB), ...(JSON.parse(raw) as Partial<LocalDatabase>) };
    // Data saved before brands existed: give every owner one brand and move their collections into it.
    if (assignMissingBrands(db)) writeDb(db);
    return db;
  } catch {
    // Corrupt data must not brick the app; start fresh but keep a backup.
    getStorage().setItem(`${STORAGE_KEY}.corrupt-${Date.now()}`, raw);
    return structuredClone(EMPTY_DB);
  }
}

export function writeDb(db: LocalDatabase): void {
  getStorage().setItem(STORAGE_KEY, JSON.stringify(db));
}

/** Reads, mutates and persists the database in one step. */
export function updateDb<T>(mutate: (db: LocalDatabase) => T): T {
  const db = readDb();
  const result = mutate(db);
  writeDb(db);
  return result;
}

export function newId(): string {
  return crypto.randomUUID();
}

/** A platform-unique brand address made from a name (mirrors the database migration). */
export function freeBrandSlug(db: LocalDatabase, name: string, exceptBrandId?: string): string {
  const taken = new Set(db.brands.filter((b) => b.id !== exceptBrandId).map((b) => b.slug));
  const base = suggestSiteSlug(name);
  if (!taken.has(base)) return base;
  for (let n = 2; ; n++) {
    const suffix = `-${n}`;
    const candidate = `${base.slice(0, SITE_SLUG_MAX - suffix.length).replace(/-+$/g, "")}${suffix}`;
    if (!taken.has(candidate)) return candidate;
  }
}

/** Returns true if it changed anything. */
function assignMissingBrands(db: LocalDatabase): boolean {
  const orphans = db.projects.filter((project) => !project.brandId);
  if (orphans.length === 0) return false;

  const brandOf = new Map<string, string>();
  for (const project of orphans) {
    let brandId = brandOf.get(project.userId);
    if (!brandId) {
      const user = db.users.find((u) => u.id === project.userId);
      const name = user?.companyName?.trim() || "My brand";
      const now = new Date().toISOString();
      const brand: Brand = { id: newId(), userId: project.userId, name, slug: freeBrandSlug(db, name), description: "", site: createDefaultBrandSite(), kitToken: null, customDomain: null, createdAt: now, updatedAt: now };
      db.brands.push(brand);
      brandId = brand.id;
      brandOf.set(project.userId, brandId);
    }
    project.brandId = brandId;
  }
  return true;
}
