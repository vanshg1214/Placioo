import type { ArConfig } from "@/lib/ar/schema";
import type { CatalogConfig } from "@/lib/catalog/schema";
import type { ShareSnapshot } from "@/lib/catalog/snapshot";
import type { EditorConfig, Look } from "@/lib/editor/schema";
import type {
  AccountRole,
  AccountStatus,
  ActivityEntry,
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

export interface LocalDatabase {
  users: LocalUserRecord[];
  /** Id of the signed-in user, if any. */
  sessionUserId: string | null;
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
}

const EMPTY_DB: LocalDatabase = {
  users: [],
  sessionUserId: null,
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
    return { ...structuredClone(EMPTY_DB), ...(JSON.parse(raw) as Partial<LocalDatabase>) };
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
