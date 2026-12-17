import { NextResponse, type NextRequest } from "next/server";

import { emailLinkDestination, parseEmailLinkType } from "@/lib/auth/email-link";
import { ROUTES } from "@/lib/constants";
import { createServerSupabase } from "@/lib/supabase/server";

/**
 * Landing page of every auth email (confirm sign-up, reset password, change
 * email). The templates send `?token_hash=…&type=…`, which is verified here
 * on the server, so the link works on ANY device — unlike the `?code=` flow,
 * which only works in the browser that asked for the email.
 * `?code=` is still accepted for emails sent with Supabase's default templates.
 */
export async function GET(request: NextRequest) {
  const { searchParams, origin } = request.nextUrl;
  const tokenHash = searchParams.get("token_hash");
  const type = parseEmailLinkType(searchParams.get("type"));
  const code = searchParams.get("code");
  const destination = emailLinkDestination(type, searchParams.get("next"));

  const supabase = await createServerSupabase();

  if (tokenHash && type) {
    const { error } = await supabase.auth.verifyOtp({ type, token_hash: tokenHash });
    if (!error) return NextResponse.redirect(`${origin}${destination}`);
  } else if (code) {
    const { error } = await supabase.auth.exchangeCodeForSession(code);
    if (!error) return NextResponse.redirect(`${origin}${destination}`);
  }

  const failure = new URL(ROUTES.login, origin);
  failure.searchParams.set("error", "link_invalid");
  return NextResponse.redirect(failure);
}
