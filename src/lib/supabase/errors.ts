import { AppError, type AppErrorCode } from "@/lib/errors";

interface SupabaseLikeError {
  message?: string;
  code?: string;
  status?: number;
  name?: string;
}

const ADMIN_RULES: ReadonlyArray<readonly [string, AppErrorCode, string]> = [
  ["cannot_change_self", "forbidden", "You can't change your own role or status. Ask another admin."],
  ["admin_must_be_demoted", "forbidden", "Remove admin access before suspending this account."],
  ["reason_required", "invalid_input", "Give a reason (up to 500 characters)."],
  ["account_suspended", "forbidden", "Reactivate this account before making it an admin."],
  ["account_not_found", "not_found", "This account no longer exists."],
  ["site_not_found", "not_found", "This site no longer exists."],
  ["forbidden", "forbidden", "Only admins can do that."],
];

/** Maps Supabase/PostgREST/Auth errors to safe, user-facing AppErrors. */
export function toAppError(error: unknown): AppError {
  if (error instanceof AppError) return error;

  const e = (error ?? {}) as SupabaseLikeError;
  const message = (e.message ?? "").toLowerCase();

  // Network failures surface as TypeError("Failed to fetch") or AuthRetryableFetchError.
  if (
    (error instanceof TypeError && message.includes("fetch")) ||
    e.name === "AuthRetryableFetchError"
  ) {
    return new AppError(
      "network",
      "Can't reach the server. Check your connection and try again.",
      { cause: error },
    );
  }

  if (e.code === "invalid_credentials" || message.includes("invalid login credentials")) {
    return new AppError("invalid_credentials", "Incorrect email or password.", { cause: error });
  }
  if (e.code === "user_already_exists" || message.includes("already registered")) {
    return new AppError("email_taken", "An account with this email already exists.", {
      cause: error,
    });
  }
  if (e.code === "weak_password") {
    return new AppError("weak_password", "Choose a stronger password.", { cause: error });
  }
  if (e.code === "email_not_confirmed" || message.includes("email not confirmed")) {
    return new AppError(
      "email_not_confirmed",
      "Confirm your email first. Check your inbox for the confirmation link.",
      { cause: error },
    );
  }
  if (e.code === "captcha_failed" || message.includes("captcha")) {
    return new AppError("captcha_failed", "The security check failed. Please complete it again.", { cause: error });
  }
  if (e.code === "provider_disabled" || message.includes("provider is not enabled")) {
    return new AppError("unknown", "This sign-in method isn't available right now.", { cause: error });
  }

  // Refusals raised by the admin functions (see migration 000006).
  const adminRule = ADMIN_RULES.find(([marker]) => message.includes(marker));
  if (adminRule) return new AppError(adminRule[1], adminRule[2], { cause: error });
  if (e.status === 429 || e.code === "over_email_send_rate_limit") {
    return new AppError("rate_limited", "Too many attempts. Please wait a moment and try again.", {
      cause: error,
    });
  }
  if (message.includes("image_limit_reached")) {
    return new AppError("limit_reached", "A product can have up to 8 images.", { cause: error });
  }
  if (e.code === "PGRST116" || e.code === "P0002") {
    return new AppError("not_found", "This item no longer exists.", { cause: error });
  }
  if (e.code === "23505") {
    return new AppError("conflict", "That name is already in use.", { cause: error });
  }
  // A suspended account's writes are refused by row-level security.
  if (message.includes("account must be active")) {
    return new AppError("suspended", "Your account is suspended.", { cause: error });
  }
  if (e.code === "42501" || e.status === 401 || e.status === 403) {
    return new AppError("unauthorized", "You don't have access to do that.", { cause: error });
  }

  return new AppError("unknown", "Something went wrong. Please try again.", { cause: error });
}
