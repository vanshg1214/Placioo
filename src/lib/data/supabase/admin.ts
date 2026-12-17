import { AppError } from "@/lib/errors";
import { getBrowserSupabase } from "@/lib/supabase/browser";
import { toAppError } from "@/lib/supabase/errors";
import type {
  AdminAccount,
  AdminAccountDetail,
  AdminAction,
  AdminEvent,
  AdminOverview,
  AdminSite,
} from "@/types/admin";
import type { AdminRepository } from "../types";

/**
 * Admin data comes only from the `admin_*` database functions (migration
 * 000006). They return camelCase JSON and refuse anyone who isn't an active
 * admin, so nothing here is trusted to the browser.
 */
export function createSupabaseAdmin(): AdminRepository {
  const supabase = getBrowserSupabase();

  async function call<T>(fn: string, args: Record<string, unknown> = {}): Promise<T> {
    const { data, error } = await supabase.rpc(fn, args);
    if (error) throw toAppError(error);
    return data as T;
  }

  return {
    overview: () => call<AdminOverview>("admin_overview"),

    async listAccounts({ search, filter, sort, limit, offset }) {
      const result = await call<{ total: number; users: AdminAccount[] }>("admin_list_users", {
        p_search: search || null,
        p_status: filter || null,
        p_sort: sort ?? "newest",
        p_limit: limit ?? 25,
        p_offset: offset ?? 0,
      });
      return { items: result.users, total: result.total };
    },

    getAccount: (userId) => call<AdminAccountDetail | null>("admin_get_user", { p_user_id: userId }),

    async listEvents({ userId, action, before, limit }) {
      const result = await call<{ events: AdminEvent[]; nextBefore: number | null }>("admin_list_events", {
        p_user_id: userId ?? null,
        p_action: action || null,
        p_before: before ?? null,
        p_limit: limit ?? 50,
      });
      return { items: result.events, nextBefore: result.nextBefore };
    },

    async listSites({ search, status, limit, offset }) {
      const result = await call<{ total: number; sites: AdminSite[] }>("admin_list_sites", {
        p_search: search || null,
        p_status: status || null,
        p_limit: limit ?? 50,
        p_offset: offset ?? 0,
      });
      return { items: result.sites, total: result.total };
    },

    async listActions({ userId, before, limit }) {
      const result = await call<{ actions: AdminAction[]; nextBefore: number | null }>("admin_list_actions", {
        p_user_id: userId ?? null,
        p_before: before ?? null,
        p_limit: limit ?? 50,
      });
      return { items: result.actions, nextBefore: result.nextBefore };
    },

    async setAccountStatus(userId, status, reason) {
      if (status === "suspended" && !reason?.trim()) {
        throw new AppError("invalid_input", "Give a reason (up to 500 characters).");
      }
      await call("admin_set_user_status", { p_user_id: userId, p_status: status, p_reason: reason?.trim() || null });
    },

    async setAccountRole(userId, role) {
      await call("admin_set_user_role", { p_user_id: userId, p_role: role });
    },

    async takeDownSite(siteId, reason) {
      if (!reason.trim()) throw new AppError("invalid_input", "Give a reason (up to 500 characters).");
      await call("admin_take_down_site", { p_site_id: siteId, p_reason: reason.trim() });
    },

    async restoreSite(siteId) {
      await call("admin_restore_site", { p_site_id: siteId });
    },
  };
}
