/**
 * Admin panel types. Produced by the `admin_*` database functions (Supabase)
 * or computed from the browser store (local mode). Dates are ISO-8601 strings.
 */
import type { AccountRole, AccountStatus } from "./domain";

export interface AccountStats {
  projects: number;
  products: number;
  /** Products with status Active. */
  activeProducts: number;
  /** Products with a generated AR-ready model. */
  arReady: number;
  /** Published sites that are online (not unpublished, not taken down). */
  liveSites: number;
  /** Products shown on the account's live sites. */
  publishedProducts: number;
  storageBytes: number;
}

export interface AdminAccount {
  id: string;
  email: string | null;
  fullName: string | null;
  companyName: string | null;
  avatarUrl: string | null;
  role: AccountRole;
  status: AccountStatus;
  suspendedAt: string | null;
  suspendedReason: string | null;
  /** "email", "google", … */
  signupProvider: string;
  termsAcceptedAt: string | null;
  emailConfirmedAt: string | null;
  createdAt: string;
  lastSignInAt: string | null;
  stats: AccountStats;
}

export interface AdminSiteSummary {
  id: string;
  /** The collection's part of the address. */
  slug: string;
  /** The brand's address (the public page is /p/<brandSlug>/collections/<slug>). */
  brandSlug: string | null;
  isPublished: boolean;
  version: number;
  publishedAt: string;
  products: number;
  takenDownAt: string | null;
  takenDownReason: string | null;
}

export interface AdminProject {
  id: string;
  name: string;
  status: "draft" | "published";
  createdAt: string;
  updatedAt: string;
  products: number;
  arReady: number;
  site: AdminSiteSummary | null;
}

export interface AdminAccountDetail extends AdminAccount {
  projects: AdminProject[];
}

export interface AdminSite extends AdminSiteSummary {
  projectId: string;
  projectName: string;
  userId: string;
  ownerEmail: string | null;
  ownerStatus: AccountStatus;
}

export type SiteState = "live" | "unpublished" | "taken_down";

export function siteState(site: Pick<AdminSiteSummary, "isPublished" | "takenDownAt">): SiteState {
  if (site.takenDownAt) return "taken_down";
  return site.isPublished ? "live" : "unpublished";
}

export interface AdminOverview {
  users: {
    total: number;
    active: number;
    suspended: number;
    admins: number;
    new7d: number;
    new30d: number;
    activeLast7d: number;
  };
  content: {
    projects: number;
    products: number;
    arReady: number;
    liveSites: number;
    takenDownSites: number;
    publishedProducts: number;
    storageBytes: number;
  };
  /** Last 30 days, oldest first. `day` is YYYY-MM-DD. */
  signupsByDay: Array<{ day: string; count: number }>;
}

export interface AdminEvent {
  id: number;
  createdAt: string;
  /** e.g. "product.created", "site.published", "user.signed_in". */
  action: string;
  userId: string;
  userEmail: string | null;
  /** Who did it; differs from userId when an admin acted on the account. */
  actorId: string | null;
  actorEmail: string | null;
  projectId: string | null;
  subjectId: string | null;
  subjectName: string | null;
  metadata: Record<string, unknown>;
}

export interface AdminAction {
  id: number;
  createdAt: string;
  adminId: string | null;
  adminEmail: string | null;
  targetUserId: string | null;
  targetEmail: string | null;
  /** e.g. "user.suspend", "site.take_down". */
  action: string;
  reason: string | null;
  details: Record<string, unknown>;
}

export type AccountFilter = "" | "active" | "suspended" | "admin";
export type AccountSort = "newest" | "oldest" | "last_active" | "most_products" | "most_published" | "most_storage";

export interface AccountQuery {
  search?: string;
  filter?: AccountFilter;
  sort?: AccountSort;
  limit?: number;
  offset?: number;
}

export interface EventQuery {
  userId?: string;
  /** An action ("site.published") or a group ("site"). */
  action?: string;
  /** Return events older than this id (paging). */
  before?: number;
  limit?: number;
}

export interface SiteQuery {
  search?: string;
  status?: "" | SiteState;
  limit?: number;
  offset?: number;
}

export interface Page<T> {
  items: T[];
  total: number;
}

export interface Cursor<T> {
  items: T[];
  /** Pass as `before` to load the next page; null when there are no more. */
  nextBefore: number | null;
}
