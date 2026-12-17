import type { User } from "@supabase/supabase-js";

import { AppError } from "@/lib/errors";
import { ROUTES } from "@/lib/constants";
import { getBrowserSupabase } from "@/lib/supabase/browser";
import { toAppError } from "@/lib/supabase/errors";
import type { AppUser } from "@/types/domain";
import type { AuthService } from "../types";

interface ProfileRow {
  full_name: string | null;
  avatar_url: string | null;
  company_name: string | null;
  role: AppUser["role"];
  status: AppUser["status"];
  suspended_reason: string | null;
}

const PROFILE_COLUMNS = "full_name,avatar_url,company_name,role,status,suspended_reason";

/** Combines the auth user with their profile row (role, status, company). */
function toAppUser(user: User, profile: ProfileRow | null): AppUser {
  const metadata = user.user_metadata as { full_name?: string; name?: string; avatar_url?: string; company_name?: string };
  return {
    id: user.id,
    email: user.email ?? "",
    fullName: profile?.full_name ?? metadata.full_name ?? metadata.name ?? null,
    avatarUrl: profile?.avatar_url ?? metadata.avatar_url ?? null,
    companyName: profile?.company_name ?? metadata.company_name ?? null,
    // Role and status only change UI here; the database enforces both.
    role: profile?.role ?? "user",
    status: profile?.status ?? "active",
    suspendedReason: profile?.suspended_reason ?? null,
  };
}

/** Where email links (confirm sign-up, reset password) land. Works on any device. */
function confirmUrl(next: string): string {
  return `${window.location.origin}${ROUTES.authConfirm}?next=${encodeURIComponent(next)}`;
}

/** Where Google sends the browser back to (same-browser code exchange). */
function callbackUrl(next: string): string {
  return `${window.location.origin}${ROUTES.authCallback}?next=${encodeURIComponent(next)}`;
}

export function createSupabaseAuth(): AuthService {
  const supabase = getBrowserSupabase();

  async function loadAccount(user: User): Promise<AppUser> {
    const { data, error } = await supabase
      .from("profiles")
      .select(PROFILE_COLUMNS)
      .eq("id", user.id)
      .maybeSingle<ProfileRow>();
    // Before migration 000006 the columns don't exist: fall back to the auth data.
    return toAppUser(user, error ? null : data);
  }

  return {
    async getCurrentUser() {
      // getSession reads local storage/cookies (no network); the proxy and RLS
      // are the authoritative checks, so this is safe for UI state.
      const { data, error } = await supabase.auth.getSession();
      if (error) throw toAppError(error);
      return data.session ? loadAccount(data.session.user) : null;
    },

    onAuthChange(listener) {
      let latest = 0;
      const { data } = supabase.auth.onAuthStateChange((_event, session) => {
        const call = ++latest;
        if (!session) {
          listener(null);
          return;
        }
        // Supabase calls made inside this callback can deadlock its auth lock,
        // so the profile is loaded after the callback returns.
        setTimeout(() => {
          loadAccount(session.user).then(
            (user) => call === latest && listener(user),
            () => call === latest && listener(toAppUser(session.user, null)),
          );
        }, 0);
      });
      return () => data.subscription.unsubscribe();
    },

    async signUp({ fullName, email, password, companyName, captchaToken }) {
      const { data, error } = await supabase.auth.signUp({
        email,
        password,
        options: {
          // Read by the handle_new_user trigger to fill the profile.
          data: { full_name: fullName, company_name: companyName ?? null, terms_accepted: true },
          emailRedirectTo: confirmUrl(ROUTES.overview),
          captchaToken,
        },
      });
      if (error) throw toAppError(error);

      // Supabase returns an obfuscated user (no identities) for an existing
      // email when confirmation is enabled, to avoid account enumeration.
      if (data.user && data.user.identities?.length === 0) {
        throw new AppError("email_taken", "An account with this email already exists.");
      }
      return { needsEmailConfirmation: data.session === null };
    },

    async signIn({ email, password, captchaToken }) {
      const { error } = await supabase.auth.signInWithPassword({ email, password, options: { captchaToken } });
      if (error) throw toAppError(error);
    },

    async signInWithGoogle(next) {
      const { error } = await supabase.auth.signInWithOAuth({
        provider: "google",
        options: {
          redirectTo: callbackUrl(next),
          // Let people pick which Google account to use.
          queryParams: { prompt: "select_account" },
        },
      });
      if (error) throw toAppError(error);
    },

    async resendConfirmation(email, options) {
      const { error } = await supabase.auth.resend({
        type: "signup",
        email,
        options: { emailRedirectTo: confirmUrl(ROUTES.overview), captchaToken: options?.captchaToken },
      });
      if (error) throw toAppError(error);
    },

    async signOut() {
      const { error } = await supabase.auth.signOut();
      if (error) throw toAppError(error);
    },

    async requestPasswordReset(email, options) {
      const { error } = await supabase.auth.resetPasswordForEmail(email, {
        redirectTo: confirmUrl(ROUTES.updatePassword),
        captchaToken: options?.captchaToken,
      });
      if (error) throw toAppError(error);
    },

    async updatePassword(password) {
      const { error } = await supabase.auth.updateUser({ password });
      if (error) throw toAppError(error);
    },

    async updateProfile({ fullName, companyName }) {
      const { data, error } = await supabase.auth.updateUser({
        data: { full_name: fullName, company_name: companyName ?? null },
      });
      if (error) throw toAppError(error);

      // The profile row is what the admin panel reads; users may update only these columns.
      const { error: profileError } = await supabase
        .from("profiles")
        .update({ full_name: fullName, company_name: companyName ?? null })
        .eq("id", data.user.id);
      if (profileError) throw toAppError(profileError);

      return loadAccount(data.user);
    },
  };
}
