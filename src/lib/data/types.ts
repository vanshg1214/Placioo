import type { ProductStatRow, TrackEvent } from "@/lib/analytics/events";
import type { BrandSiteConfig } from "@/lib/brand-site/schema";
import type {
  AccountQuery,
  AdminAccount,
  AdminAccountDetail,
  AdminAction,
  AdminEvent,
  AdminOverview,
  AdminSite,
  Cursor,
  EventQuery,
  Page,
  SiteQuery,
} from "@/types/admin";
import type {
  AccountRole,
  AccountStatus,
  ActivityEntry,
  AppUser,
  Brand,
  Category,
  ArModelInfo,
  ModelFormat,
  ModelStats,
  Product,
  ProductImage,
  Project,
  ValidationIssue,
} from "@/types/domain";
import type { UpdateProductInput } from "@/lib/schemas/product";
import type { EditorConfig, Look } from "@/lib/editor/schema";
import type { ArConfig } from "@/lib/ar/schema";
import type { CatalogConfig } from "@/lib/catalog/schema";
import type { ShareSnapshot } from "@/lib/catalog/snapshot";
import type { CreateProjectInput, UpdateProjectInput } from "@/lib/schemas/project";
import type { CreateBrandInput, UpdateBrandInput } from "@/lib/schemas/brand";
import type { BrandKit, BrandSite } from "@/lib/catalog/snapshot";
import type { LoginInput } from "@/lib/schemas/auth";

/**
 * Backend-agnostic contracts. UI code depends ONLY on these interfaces,
 * never on Supabase or the local adapter directly.
 *
 * Every method rejects with an `AppError` (see lib/errors.ts) whose message
 * is safe to display.
 */

export interface SignUpResult {
  /** True when the user must confirm their email before signing in. */
  needsEmailConfirmation: boolean;
}

export interface SignUpCredentials {
  fullName: string;
  email: string;
  password: string;
  companyName?: string;
}

/** Token from the CAPTCHA widget, when CAPTCHA is enabled. Supabase verifies it. */
export interface CaptchaOption {
  captchaToken?: string;
}

export interface AuthService {
  /** The signed-in user with their account (role, status), or null. */
  getCurrentUser(): Promise<AppUser | null>;
  /** Subscribes to sign-in/sign-out. Returns an unsubscribe function. */
  onAuthChange(listener: (user: AppUser | null) => void): () => void;
  /** The form must have collected the user's acceptance of the terms (it is recorded with the account). */
  signUp(input: SignUpCredentials & CaptchaOption): Promise<SignUpResult>;
  signIn(input: LoginInput & CaptchaOption): Promise<void>;
  /**
   * Leaves the app for Google's sign-in page; the browser comes back to
   * `/auth/callback` and then to `next`. Also creates the account on first use.
   */
  signInWithGoogle(next: string): Promise<void>;
  /** Sends the sign-up confirmation email again. */
  resendConfirmation(email: string, options?: CaptchaOption): Promise<void>;
  signOut(): Promise<void>;
  requestPasswordReset(email: string, options?: CaptchaOption): Promise<void>;
  updatePassword(password: string): Promise<void>;
  updateProfile(input: { fullName: string; companyName?: string }): Promise<AppUser>;
}

/**
 * Platform administration. Every method requires an active admin; the
 * database refuses anyone else ("forbidden"). Actions are logged with the
 * admin's id and reason.
 */
export interface AdminRepository {
  overview(): Promise<AdminOverview>;
  listAccounts(query: AccountQuery): Promise<Page<AdminAccount>>;
  getAccount(userId: string): Promise<AdminAccountDetail | null>;
  listEvents(query: EventQuery): Promise<Cursor<AdminEvent>>;
  listSites(query: SiteQuery): Promise<Page<AdminSite>>;
  listActions(query: { userId?: string; before?: number; limit?: number }): Promise<Cursor<AdminAction>>;
  /** Suspending requires a reason. Admins cannot change their own status. */
  setAccountStatus(userId: string, status: AccountStatus, reason?: string): Promise<void>;
  /** Admins cannot change their own role. */
  setAccountRole(userId: string, role: AccountRole): Promise<void>;
  takeDownSite(siteId: string, reason: string): Promise<void>;
  restoreSite(siteId: string): Promise<void>;
}

/**
 * Client brands. A brand owns the public address of its links and groups its
 * collections. Deleting a brand is refused while it still has collections
 * (delete those first, so their files are removed too).
 */
export interface BrandRepository {
  /** All brands of the signed-in user, alphabetically. */
  list(): Promise<Brand[]>;
  get(id: string): Promise<Brand | null>;
  create(input: CreateBrandInput): Promise<Brand>;
  /** Changing the address changes every link of the brand (old links stop working). */
  update(id: string, input: UpdateBrandInput): Promise<Brand>;
  /** Saves the brand's website settings. They are live as soon as they're saved. */
  saveSite(id: string, site: BrandSiteConfig): Promise<Brand>;
  /**
   * The client delivery page's private link: create it, replace it (the old link
   * stops working) or remove it (the page goes offline).
   */
  setKitLink(id: string, action: "create" | "replace" | "remove"): Promise<Brand>;
  /**
   * Connects the brand's website to its own domain (null disconnects it). The
   * domain is cleaned and checked; one domain belongs to one brand.
   */
  setDomain(id: string, domain: string | null): Promise<Brand>;
  remove(id: string): Promise<void>;
  /** Is this address free (for `brandId`, when renaming)? Brand addresses are unique on the platform. */
  checkSlug(slug: string, brandId?: string): Promise<SlugStatus>;
}

/** A new collection: its details and the brand it belongs to. */
export type NewProjectInput = CreateProjectInput & { brandId: string };

export interface ProjectRepository {
  /** All collections of the signed-in user (every brand), most recently updated first. */
  list(): Promise<Project[]>;
  get(id: string): Promise<Project | null>;
  create(input: NewProjectInput): Promise<Project>;
  update(id: string, input: UpdateProjectInput): Promise<Project>;
  duplicate(id: string): Promise<Project>;
  remove(id: string): Promise<void>;
  recentActivity(limit: number): Promise<ActivityEntry[]>;
}

/** A validated model ready to be stored. Produced by `inspectModelFile` plus thumbnail generation. */
export interface ModelUpload {
  /** Normalised GLB bytes. */
  glb: Blob;
  /** Original file name, kept for display. */
  fileName: string;
  /** Format the user originally uploaded. */
  format: ModelFormat;
  stats: ModelStats;
  /** Warnings and notes only; files with errors never reach the repository. */
  issues: ValidationIssue[];
  /** Preview image, or null when it could not be rendered. */
  thumbnail: Blob | null;
}

/** Called with a value between 0 and 1 while bytes are being uploaded. */
export type UploadProgress = (fraction: number) => void;

export interface ProductRepository {
  list(projectId: string): Promise<Product[]>;
  get(id: string): Promise<Product | null>;
  /**
   * Stores the model and creates the product. Nothing is left behind if any
   * step fails: uploaded files are removed again.
   */
  create(
    input: { projectId: string; name: string; categoryId?: string | null },
    model: ModelUpload,
    onProgress?: UploadProgress,
  ): Promise<Product>;
  update(id: string, input: UpdateProductInput): Promise<Product>;
  /** Swaps the product's model; the previous file is deleted only after the new one is saved. */
  replaceModel(id: string, model: ModelUpload, onProgress?: UploadProgress): Promise<Product>;
  /** Deletes the product, its model, thumbnail and images (database rows and stored files). */
  remove(id: string): Promise<void>;
  /** Short-lived URL to the product's GLB for in-app preview. */
  getModelUrl(id: string): Promise<string>;

  listImages(productId: string): Promise<ProductImage[]>;
  addImage(productId: string, file: File): Promise<ProductImage>;
  removeImage(imageId: string): Promise<void>;
}

export interface CategoryRepository {
  list(projectId: string): Promise<Category[]>;
  create(projectId: string, name: string): Promise<Category>;
  rename(id: string, name: string): Promise<Category>;
  /** Products in the category become uncategorised. */
  remove(id: string): Promise<void>;
}

/** A product's saved editor state. */
export interface StoredAppearance {
  productId: string;
  config: EditorConfig;
  updatedAt: string;
}

export interface AppearanceRepository {
  /** Saved state, or null if the product has never been edited. Always schema-validated. */
  get(productId: string): Promise<StoredAppearance | null>;
  /** Creates or replaces the product's saved state. */
  save(productId: string, config: EditorConfig): Promise<StoredAppearance>;
  /** Forgets all edits, so the editor opens with defaults again. */
  clear(productId: string): Promise<void>;
}

/** A user-saved lighting look, reusable across the project's products. */
export interface LookPreset {
  id: string;
  projectId: string;
  name: string;
  look: Look;
  createdAt: string;
}

export interface LookPresetRepository {
  list(projectId: string): Promise<LookPreset[]>;
  create(projectId: string, name: string, look: Look): Promise<LookPreset>;
  rename(id: string, name: string): Promise<LookPreset>;
  /** Copies a preset under a free name ("Name (copy)", "Name (copy 2)", …). */
  duplicate(id: string): Promise<LookPreset>;
  remove(id: string): Promise<void>;
}

/** AR settings and the generated AR-ready model of a product. */
export interface ArRepository {
  /** Saved settings, or the defaults when none were saved. Always validated. */
  getConfig(productId: string): Promise<ArConfig>;
  saveConfig(productId: string, config: ArConfig): Promise<ArConfig>;
  /**
   * Stores a freshly generated AR file, replacing any previous one. The old file
   * is deleted only after the new one is saved.
   */
  saveModel(
    productId: string,
    glb: Blob,
    info: Omit<ArModelInfo, "fileSize" | "bakedAt">,
    onProgress?: UploadProgress,
  ): Promise<ArModelInfo>;
  /** Short-lived URL to the AR file, or null when none has been generated. */
  getModelUrl(productId: string): Promise<string | null>;
  /** Deletes the generated AR file (the original model is untouched). */
  clearModel(productId: string): Promise<void>;
}

/** A project's sharing settings (which products are shared, the optional catalogue). */
export interface CatalogRepository {
  /** Saved settings, or null if the project has never had any. Always validated. */
  getConfig(projectId: string): Promise<CatalogConfig | null>;
  saveConfig(projectId: string, config: CatalogConfig): Promise<void>;
}

export type SlugStatus = "available" | "taken" | "reserved" | "invalid";

export interface PublishedSite {
  projectId: string;
  /** The collection's part of its address, unique within the brand. */
  slug: string;
  isPublished: boolean;
  /** Increases with every publish. 0 means never published. */
  version: number;
  publishedAt: string;
  /** Set when an admin took the site offline; it stays offline until an admin restores it. */
  takenDownAt: string | null;
  takenDownReason: string | null;
}

/** One product's files, copied into public storage for a publication. */
export interface StagedProduct {
  modelUrl: string;
  modelBytes: number;
  posterUrl: string | null;
  /** Public-storage paths that were written (for cleanup). */
  paths: string[];
}

/** Makes an iPhone/iPad AR file (USDZ) from an AR-ready GLB. */
export type UsdzConverter = (glb: Uint8Array) => Promise<Uint8Array>;

/**
 * Publishing: turn the draft into a public, immutable snapshot.
 * The orchestration (bake, stage, snapshot, commit, rollback) lives in
 * `lib/publish/publish.ts`; this contract is only the storage-specific part.
 */
export interface PublishRepository {
  /** The collection's site (published or not), or null if it never was published. */
  getSite(projectId: string): Promise<PublishedSite | null>;
  /** Is this collection address free within the collection's brand? */
  checkSlug(slug: string, projectId: string): Promise<SlugStatus>;
  /**
   * Product addresses already live in the brand's OTHER collections. Product links
   * are `/p/<brand>/<product>`, so a product address must be unique in the brand.
   */
  brandProductSlugs(projectId: string): Promise<{ slug: string; collection: string }[]>;
  /** Copies one product's AR-ready model and poster into public storage for `version`. */
  stageProduct(projectId: string, version: number, productId: string): Promise<StagedProduct>;
  /** Converts the product's AR-ready model to USDZ and stores it publicly for `version`. */
  stageUsdz(
    projectId: string,
    version: number,
    productId: string,
    convert: UsdzConverter,
  ): Promise<{ url: string; path: string }>;
  /** Makes the snapshot live and deletes the previous version's files. */
  commit(
    projectId: string,
    input: { slug: string; snapshot: ShareSnapshot; assetPaths: string[]; version: number },
  ): Promise<PublishedSite>;
  /** Deletes public files written for a publication that failed part-way. */
  discard(paths: string[]): Promise<void>;
  /** Takes the site offline: its files are deleted and its address no longer serves anything. */
  unpublish(projectId: string): Promise<void>;
  // Public reads (used by public pages in local mode, and by the owner's previews).
  /** The live collection of the brand that shares this product, or null. */
  getBrandProduct(brandSlug: string, productSlug: string): Promise<ShareSnapshot | null>;
  /** One live collection of the brand, or null. */
  getBrandCollection(brandSlug: string, collectionSlug: string): Promise<ShareSnapshot | null>;
  /** The brand and all its live collections, or null if the brand doesn't exist or is offline. */
  getBrandSite(brandSlug: string): Promise<BrandSite | null>;
  /** A brand's client delivery page by its private code, or null if the code is wrong, removed or the brand is offline. */
  getBrandKit(token: string): Promise<BrandKit | null>;
}

/**
 * Product analytics: daily totals per product and source, nothing about
 * individual visitors.
 */
export interface AnalyticsRepository {
  /** Counts one event for a live product; anything else is ignored. Never throws for bad input. */
  record(event: TrackEvent): Promise<void>;
  /** The signed-in owner's daily totals for one brand, from `fromDay` (YYYY-MM-DD, UTC) onwards. */
  brandStats(brandId: string, fromDay: string): Promise<ProductStatRow[]>;
}

export interface DataBackend {
  readonly kind: "supabase" | "local";
  readonly auth: AuthService;
  readonly brands: BrandRepository;
  readonly projects: ProjectRepository;
  readonly products: ProductRepository;
  readonly categories: CategoryRepository;
  readonly appearances: AppearanceRepository;
  readonly lookPresets: LookPresetRepository;
  readonly ar: ArRepository;
  readonly catalog: CatalogRepository;
  readonly publish: PublishRepository;
  readonly analytics: AnalyticsRepository;
  readonly admin: AdminRepository;
}
