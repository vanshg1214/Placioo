import type { EmailOtpType } from "@supabase/supabase-js";

import { ROUTES } from "@/lib/constants";
import { safeRedirectPath } from "@/lib/utils/redirect";

const EMAIL_LINK_TYPES = ["signup", "invite", "magiclink", "recovery", "email_change", "email"] as const;
type EmailLinkType = (typeof EMAIL_LINK_TYPES)[number];

/** The `type` of an email link, or null when it isn't one Supabase sends. */
export function parseEmailLinkType(value: string | null): EmailLinkType | null {
  return EMAIL_LINK_TYPES.find((type) => type === value) ?? null;
}

/** Where to go after a verified link: `next` when it is a safe local path, else the natural page for the link. */
export function emailLinkDestination(type: EmailOtpType | null, next: string | null): string {
  const fallback =
    type === "recovery" ? ROUTES.updatePassword : type === "email_change" ? ROUTES.settings : ROUTES.overview;
  return safeRedirectPath(next, fallback);
}

/** Error codes the login page understands (`/login?error=…`). */
export type AuthLinkError = "link_invalid" | "oauth_failed" | "oauth_cancelled";

/** Maps an OAuth provider's error (`?error=access_denied`) to a login-page message code. */
export function oauthErrorCode(error: string | null): AuthLinkError {
  return error === "access_denied" ? "oauth_cancelled" : "oauth_failed";
}
