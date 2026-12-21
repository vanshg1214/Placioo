/**
 * Domain types shared by every data backend (Supabase, local) and the UI.
 * Dates are ISO-8601 strings so they serialise safely across boundaries.
 */

import type { BrandSiteConfig } from "@/lib/brand-site/schema";

export type AccountRole = "user" | "admin";
export type AccountStatus = "active" | "suspended";

export interface AppUser {
  id: string;
  email: string;
  fullName: string | null;
  avatarUrl: string | null;
  companyName: string | null;
  /** Set by admins only; never by the user. */
  role: AccountRole;
  status: AccountStatus;
  /** Why the account was suspended (shown to the user). */
  suspendedReason: string | null;
}

export type ProjectStatus = "draft" | "published";

/**
 * A client brand. It owns the public web address (`/p/<brand slug>/...`) and
 * groups the brand's collections. In the interface a project is a "collection".
 */
export interface Brand {
  id: string;
  userId: string;
  name: string;
  /** Public address: the first part of every link of the brand. Unique on the platform. */
  slug: string;
  description: string;
  /** The brand's website settings (the page at /p/<slug>). */
  site: BrandSiteConfig;
  /** Private code of the client delivery page (/kit/<code>); null while the page is off. */
  kitToken: string | null;
  /** The brand's own domain for its website (such as ar.example.com), or null. */
  customDomain: string | null;
  createdAt: string;
  updatedAt: string;
}

/** A collection of products (shown as "Collection" in the interface; stored as a project). */
export interface Project {
  id: string;
  userId: string;
  /** The brand this collection belongs to. */
  brandId: string;
  name: string;
  slug: string;
  description: string;
  thumbnailUrl: string | null;
  status: ProjectStatus;
  /** Number of products; each product owns exactly one 3D model. */
  modelCount: number;
  createdAt: string;
  updatedAt: string;
}

export type ActivityAction =
  | "project.created"
  | "project.renamed"
  | "project.duplicated"
  | "project.deleted";

export interface ActivityEntry {
  id: string;
  action: ActivityAction;
  /** Null once the project has been deleted. */
  projectId: string | null;
  /** Project name captured at the time of the event. */
  projectName: string;
  createdAt: string;
}

export interface DashboardStats {
  totalProjects: number;
  totalModels: number;
  publishedCatalogs: number;
  draftProjects: number;
}

// ---------------------------------------------------------------------------
// Phase 2 — products & 3D models
// ---------------------------------------------------------------------------

export type ProductStatus = "draft" | "active" | "archived";

export type ModelFormat = "glb" | "gltf";

export type IssueSeverity = "error" | "warning" | "info";

/** One finding from model validation. Errors block upload; the rest are advice. */
export interface ValidationIssue {
  severity: IssueSeverity;
  /** Stable machine-readable code (used by tests and analytics). */
  code: string;
  /** Plain-language, user-facing explanation including how to fix it. */
  message: string;
}

/** Measured properties of a model. All lengths are in glTF units (metres). */
export interface ModelStats {
  triangles: number;
  vertices: number;
  meshes: number;
  materials: number;
  textures: number;
  animations: number;
  /** Largest texture edge in pixels, or null when no texture could be measured. */
  maxTextureSize: number | null;
  /** Axis-aligned size [x, y, z] of the default scene, or null if unknown. */
  size: [number, number, number] | null;
  extensionsUsed: string[];
}

/** The AR-ready file generated from a product's model and edits. */
export interface ArModelInfo {
  fileSize: number;
  bakedAt: string;
  /** Fingerprint of the model and edits it was built from; a mismatch means it is out of date. */
  sourceHash: string;
  edits: { materialsEdited: number; partsHidden: number; transformApplied: boolean };
  /** Real-world size [x, y, z] of the exported file, in metres. */
  size: [number, number, number] | null;
  /** Height of the model's lowest point above the floor origin, in metres (0 = sits exactly on it). */
  minY: number | null;
  /** How far the model was moved to stand centred on the floor, in metres. Missing on older files. */
  shift?: [number, number, number] | null;
}

export interface ModelAsset {
  id: string;
  productId: string;
  projectId: string;
  /** Format the user uploaded. Stored files are always GLB. */
  format: ModelFormat;
  fileName: string;
  fileSize: number;
  stats: ModelStats;
  /** Warnings and notes recorded at upload time (errors never get this far). */
  issues: ValidationIssue[];
  /** Null until the AR-ready file has been generated. */
  ar: ArModelInfo | null;
  createdAt: string;
}

export interface Category {
  id: string;
  projectId: string;
  name: string;
  sortOrder: number;
}

export interface Product {
  id: string;
  projectId: string;
  categoryId: string | null;
  name: string;
  slug: string;
  description: string;
  /** Null means "no price shown". */
  price: number | null;
  currency: string;
  status: ProductStatus;
  arEnabled: boolean;
  /** Custom specifications (label → value), shown on the product page. */
  metadata: Record<string, string>;
  thumbnailUrl: string | null;
  model: ModelAsset | null;
  imageCount: number;
  createdAt: string;
  updatedAt: string;
}

export interface ProductImage {
  id: string;
  productId: string;
  url: string;
  alt: string;
  sortOrder: number;
}
