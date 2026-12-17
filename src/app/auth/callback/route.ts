import { NextResponse, type NextRequest } from "next/server";

import { oauthErrorCode } from "@/lib/auth/email-link";
import { ROUTES } from "@/lib/constants";
import { createServerSupabase } from "@/lib/supabase/server";
import { safeRedirectPath } from "@/lib/utils/redirect";

/**
 * Where Google sign-in returns to: exchanges the one-time `code` for a session
 * cookie. (Older confirmation emails also used this route; new ones go to
 * /auth/confirm.)
 */
export async function GET(request: NextRequest) {
  const { searchParams, origin } = request.nextUrl;
  const code = searchParams.get("code");
  const next = safeRedirectPath(searchParams.get("next"), ROUTES.overview);
  const failure = new URL(ROUTES.login, origin);

  // The provider sends ?error=… when the user cancels or sign-in fails.
  const providerError = searchParams.get("error");
  if (providerError) {
    failure.searchParams.set("error", oauthErrorCode(providerError));
    return NextResponse.redirect(failure);
  }

  if (code) {
    const supabase = await createServerSupabase();
    const { error } = await supabase.auth.exchangeCodeForSession(code);
    if (!error) return NextResponse.redirect(`${origin}${next}`);
  }

  failure.searchParams.set("error", code ? "oauth_failed" : "link_invalid");
  return NextResponse.redirect(failure);
}
