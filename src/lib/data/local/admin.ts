import { AppError } from "@/lib/errors";
import {
  siteState,
  type AccountStats,
  type AdminAccount,
  type AdminAccountDetail,
  type AdminAction,
  type AdminEvent,
  type AdminSite,
  type AdminSiteSummary,
} from "@/types/admin";
import type { AdminRepository } from "../types";
import { readDb, updateDb, type LocalDatabase, type LocalSiteRecord, type LocalUserRecord } from "./store";

/**
 * Local dev mode stand-in for the admin database functions, so the admin panel
 * works without Supabase. It mirrors their rules (admins only, no changes to
 * yourself, reasons required) but the activity feed is thinner: local mode
 * records sign-ups, sign-ins, project changes and admin actions only.
 */

const MAX_REASON = 500;

function requireAdmin(db: LocalDatabase): LocalUserRecord {
  const me = db.users.find((u) => u.id === db.sessionUserId);
  if (!me) throw new AppError("unauthorized", "Please sign in to continue.");
  if ((me.role ?? "user") !== "admin" || me.status === "suspended") {
    throw new AppError("forbidden", "Only admins can do that.");
  }
  return me;
}

function cleanReason(reason: string | undefined): string {
  const value = reason?.trim() ?? "";
  if (!value || value.length > MAX_REASON) throw new AppError("invalid_input", "Give a reason (up to 500 characters).");
  return value;
}

const isLive = (site: LocalSiteRecord) => site.isPublished && !site.takenDownAt;
const snapshotProducts = (site: LocalSiteRecord) => (isLive(site) ? (site.snapshot?.products.length ?? 0) : 0);

function statsFor(db: LocalDatabase, userId: string): AccountStats {
  const products = db.products.filter((p) => p.userId === userId);
  const assets = db.assets.filter((a) => a.userId === userId);
  const sites = db.sites.filter((s) => s.userId === userId);
  return {
    projects: db.projects.filter((p) => p.userId === userId).length,
    products: products.length,
    activeProducts: products.filter((p) => p.status === "active").length,
    arReady: assets.filter((a) => a.ar !== null).length,
    liveSites: sites.filter(isLive).length,
    publishedProducts: sites.reduce((sum, site) => sum + snapshotProducts(site), 0),
    // Model and AR files; local mode doesn't track image or thumbnail sizes.
    storageBytes: assets.reduce((sum, a) => sum + a.fileSize + (a.ar?.fileSize ?? 0), 0),
  };
}

function toAccount(db: LocalDatabase, user: LocalUserRecord): AdminAccount {
  return {
    id: user.id,
    email: user.email,
    fullName: user.fullName,
    companyName: user.companyName ?? null,
    avatarUrl: null,
    role: user.role ?? "user",
    status: user.status ?? "active",
    suspendedAt: user.suspendedAt ?? null,
    suspendedReason: user.suspendedReason ?? null,
    signupProvider: "email",
    termsAcceptedAt: user.createdAt,
    // Local mode has no email confirmation.
    emailConfirmedAt: user.createdAt,
    createdAt: user.createdAt,
    lastSignInAt: user.lastSignInAt ?? null,
    stats: statsFor(db, user.id),
  };
}

/** Local sites have no id of their own; the project id identifies them (one site per project). */
function toSiteSummary(db: LocalDatabase, site: LocalSiteRecord): AdminSiteSummary {
  const brandId = db.projects.find((p) => p.id === site.projectId)?.brandId;
  return {
    id: site.projectId,
    slug: site.slug,
    brandSlug: db.brands.find((b) => b.id === brandId)?.slug ?? null,
    isPublished: site.isPublished,
    version: site.version,
    publishedAt: site.publishedAt,
    // What the site shows (or showed, if taken down), like the database's snapshot count.
    products: site.snapshot?.products.length ?? 0,
    takenDownAt: site.takenDownAt ?? null,
    takenDownReason: site.takenDownReason ?? null,
  };
}

function matches(text: string | null | undefined, search: string): boolean {
  return (text ?? "").toLowerCase().includes(search);
}

/** Builds the activity feed from what local mode records, newest first. */
function buildEvents(db: LocalDatabase): AdminEvent[] {
  const emailOf = (id: string | null) => db.users.find((u) => u.id === id)?.email ?? null;
  const raw: Array<Omit<AdminEvent, "id" | "userEmail" | "actorEmail">> = [];

  for (const user of db.users) {
    raw.push({ createdAt: user.createdAt, action: "user.signed_up", userId: user.id, actorId: user.id, projectId: null, subjectId: null, subjectName: user.email, metadata: { provider: "email" } });
    if (user.lastSignInAt) {
      raw.push({ createdAt: user.lastSignInAt, action: "user.signed_in", userId: user.id, actorId: user.id, projectId: null, subjectId: null, subjectName: user.email, metadata: {} });
    }
  }
  for (const entry of db.activity) {
    raw.push({ createdAt: entry.createdAt, action: entry.action, userId: entry.userId, actorId: entry.userId, projectId: entry.projectId, subjectId: entry.projectId, subjectName: entry.projectName, metadata: {} });
  }
  const adminEventNames: Record<string, string> = {
    "user.suspend": "user.suspended",
    "user.reactivate": "user.reactivated",
    "user.make_admin": "user.role_changed",
    "user.remove_admin": "user.role_changed",
    "site.take_down": "site.taken_down",
    "site.restore": "site.restored",
  };
  for (const action of db.adminActions) {
    if (!action.targetUserId) continue;
    raw.push({
      createdAt: action.createdAt,
      action: adminEventNames[action.action] ?? action.action,
      userId: action.targetUserId,
      actorId: action.adminId,
      projectId: null,
      subjectId: null,
      subjectName: typeof action.details.slug === "string" ? action.details.slug : emailOf(action.targetUserId),
      metadata: action.reason ? { reason: action.reason } : {},
    });
  }

  // Oldest first gives stable ids; the feed is then shown newest first.
  raw.sort((a, b) => a.createdAt.localeCompare(b.createdAt));
  return raw
    .map((event, index) => ({ ...event, id: index + 1, userEmail: emailOf(event.userId), actorEmail: emailOf(event.actorId) }))
    .reverse();
}

function logAction(db: LocalDatabase, admin: LocalUserRecord, targetUserId: string, action: string, reason: string | null, details: Record<string, unknown> = {}) {
  db.adminActions.push({
    id: (db.adminActions.at(-1)?.id ?? 0) + 1,
    createdAt: new Date().toISOString(),
    adminId: admin.id,
    targetUserId,
    action,
    reason,
    details,
  });
}

function findSite(db: LocalDatabase, siteId: string): LocalSiteRecord {
  const site = db.sites.find((s) => s.projectId === siteId);
  if (!site) throw new AppError("not_found", "This site no longer exists.");
  return site;
}

export function createLocalAdmin(): AdminRepository {
  return {
    async overview() {
      const db = readDb();
      requireAdmin(db);
      const since = (days: number) => Date.now() - days * 86_400_000;
      const all = db.users.map((user) => toAccount(db, user));

      const today = new Date();
      today.setUTCHours(0, 0, 0, 0);
      const signupsByDay = Array.from({ length: 30 }, (_, index) => {
        const day = new Date(today.getTime() - (29 - index) * 86_400_000);
        const key = day.toISOString().slice(0, 10);
        return { day: key, count: db.users.filter((u) => u.createdAt.slice(0, 10) === key).length };
      });

      return {
        users: {
          total: all.length,
          active: all.filter((u) => u.status === "active").length,
          suspended: all.filter((u) => u.status === "suspended").length,
          admins: all.filter((u) => u.role === "admin").length,
          new7d: all.filter((u) => Date.parse(u.createdAt) >= since(7)).length,
          new30d: all.filter((u) => Date.parse(u.createdAt) >= since(30)).length,
          activeLast7d: all.filter((u) => u.lastSignInAt && Date.parse(u.lastSignInAt) >= since(7)).length,
        },
        content: {
          projects: db.projects.length,
          products: db.products.length,
          arReady: db.assets.filter((a) => a.ar !== null).length,
          liveSites: db.sites.filter(isLive).length,
          takenDownSites: db.sites.filter((s) => s.takenDownAt).length,
          publishedProducts: db.sites.reduce((sum, site) => sum + snapshotProducts(site), 0),
          storageBytes: all.reduce((sum, u) => sum + u.stats.storageBytes, 0),
        },
        signupsByDay,
      };
    },

    async listAccounts({ search = "", filter = "", sort = "newest", limit = 25, offset = 0 }) {
      const db = readDb();
      requireAdmin(db);
      const term = search.trim().toLowerCase();
      const accounts = db.users
        .map((user) => toAccount(db, user))
        .filter((a) => !term || matches(a.email, term) || matches(a.fullName, term) || matches(a.companyName, term))
        .filter((a) => !filter || (filter === "admin" ? a.role === "admin" : a.status === filter));

      const by = {
        newest: (a: AdminAccount, b: AdminAccount) => b.createdAt.localeCompare(a.createdAt),
        oldest: (a: AdminAccount, b: AdminAccount) => a.createdAt.localeCompare(b.createdAt),
        last_active: (a: AdminAccount, b: AdminAccount) => (b.lastSignInAt ?? "").localeCompare(a.lastSignInAt ?? ""),
        most_products: (a: AdminAccount, b: AdminAccount) => b.stats.products - a.stats.products,
        most_published: (a: AdminAccount, b: AdminAccount) => b.stats.publishedProducts - a.stats.publishedProducts,
        most_storage: (a: AdminAccount, b: AdminAccount) => b.stats.storageBytes - a.stats.storageBytes,
      }[sort];
      accounts.sort((a, b) => by(a, b) || b.createdAt.localeCompare(a.createdAt));

      return { items: accounts.slice(offset, offset + limit), total: accounts.length };
    },

    async getAccount(userId): Promise<AdminAccountDetail | null> {
      const db = readDb();
      requireAdmin(db);
      const user = db.users.find((u) => u.id === userId);
      if (!user) return null;

      const projects = db.projects
        .filter((p) => p.userId === userId)
        .sort((a, b) => b.updatedAt.localeCompare(a.updatedAt))
        .map((project) => {
          const site = db.sites.find((s) => s.projectId === project.id);
          return {
            id: project.id,
            name: project.name,
            status: project.status,
            createdAt: project.createdAt,
            updatedAt: project.updatedAt,
            products: db.products.filter((p) => p.projectId === project.id).length,
            arReady: db.assets.filter((a) => a.projectId === project.id && a.ar !== null).length,
            site: site ? toSiteSummary(db, site) : null,
          };
        });
      return { ...toAccount(db, user), projects };
    },

    async listEvents({ userId, action, before, limit = 50 }) {
      const db = readDb();
      requireAdmin(db);
      const events = buildEvents(db).filter(
        (e) =>
          (!userId || e.userId === userId) &&
          (!action || e.action === action || (!action.includes(".") && e.action.startsWith(`${action}.`))) &&
          (before === undefined || e.id < before),
      );
      const items = events.slice(0, limit);
      return { items, nextBefore: items.length === limit && events.length > limit ? items[items.length - 1].id : null };
    },

    async listSites({ search = "", status = "", limit = 50, offset = 0 }) {
      const db = readDb();
      requireAdmin(db);
      const term = search.trim().toLowerCase();
      const sites: AdminSite[] = db.sites
        .map((site) => {
          const owner = db.users.find((u) => u.id === site.userId);
          return {
            ...toSiteSummary(db, site),
            projectId: site.projectId,
            projectName: db.projects.find((p) => p.id === site.projectId)?.name ?? "",
            userId: site.userId,
            ownerEmail: owner?.email ?? null,
            ownerStatus: owner?.status ?? "active",
          };
        })
        .filter((s) => !term || matches(s.slug, term) || matches(s.brandSlug, term) || matches(s.projectName, term) || matches(s.ownerEmail, term))
        .filter((s) => !status || siteState(s) === status)
        .sort((a, b) => b.publishedAt.localeCompare(a.publishedAt));
      return { items: sites.slice(offset, offset + limit), total: sites.length };
    },

    async listActions({ userId, before, limit = 50 }) {
      const db = readDb();
      requireAdmin(db);
      const emailOf = (id: string | null) => db.users.find((u) => u.id === id)?.email ?? null;
      const actions: AdminAction[] = [...db.adminActions]
        .reverse()
        .filter((a) => (!userId || a.targetUserId === userId) && (before === undefined || a.id < before))
        .map((a) => ({ ...a, adminEmail: emailOf(a.adminId), targetEmail: emailOf(a.targetUserId) }));
      const items = actions.slice(0, limit);
      return { items, nextBefore: items.length === limit && actions.length > limit ? items[items.length - 1].id : null };
    },

    async setAccountStatus(userId, status, reason) {
      updateDb((db) => {
        const admin = requireAdmin(db);
        if (userId === admin.id) throw new AppError("forbidden", "You can't change your own role or status. Ask another admin.");
        const target = db.users.find((u) => u.id === userId);
        if (!target) throw new AppError("not_found", "This account no longer exists.");
        if (status === "suspended" && (target.role ?? "user") === "admin") {
          throw new AppError("forbidden", "Remove admin access before suspending this account.");
        }
        const why = status === "suspended" ? cleanReason(reason) : null;
        if ((target.status ?? "active") === status) return;

        target.status = status;
        target.suspendedAt = why ? new Date().toISOString() : null;
        target.suspendedReason = why;
        logAction(db, admin, userId, status === "suspended" ? "user.suspend" : "user.reactivate", why);
      });
    },

    async setAccountRole(userId, role) {
      updateDb((db) => {
        const admin = requireAdmin(db);
        if (userId === admin.id) throw new AppError("forbidden", "You can't change your own role or status. Ask another admin.");
        const target = db.users.find((u) => u.id === userId);
        if (!target) throw new AppError("not_found", "This account no longer exists.");
        if (role === "admin" && target.status === "suspended") {
          throw new AppError("forbidden", "Reactivate this account before making it an admin.");
        }
        if ((target.role ?? "user") === role) return;

        target.role = role;
        logAction(db, admin, userId, role === "admin" ? "user.make_admin" : "user.remove_admin", null, { role });
      });
    },

    async takeDownSite(siteId, reason) {
      updateDb((db) => {
        const admin = requireAdmin(db);
        const why = cleanReason(reason);
        const site = findSite(db, siteId);
        if (site.takenDownAt) return;
        site.takenDownAt = new Date().toISOString();
        site.takenDownReason = why;
        logAction(db, admin, site.userId, "site.take_down", why, { siteId, slug: site.slug });
      });
    },

    async restoreSite(siteId) {
      updateDb((db) => {
        const admin = requireAdmin(db);
        const site = findSite(db, siteId);
        if (!site.takenDownAt) return;
        site.takenDownAt = null;
        site.takenDownReason = null;
        logAction(db, admin, site.userId, "site.restore", null, { siteId, slug: site.slug });
      });
    },
  };
}
