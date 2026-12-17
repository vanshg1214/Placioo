import { createServerClient } from "@supabase/ssr";
import { NextResponse, type NextRequest } from "next/server";

import { AUTH_ONLY_PATHS, PROTECTED_PREFIXES, ROUTES } from "@/lib/constants";
import { env } from "@/lib/env";

function matchesPath(pathname: string, base: string): boolean {
  return pathname === base || pathname.startsWith(`${base}/`);
}

/**
 * Refreshes the Supabase session cookie and applies optimistic route guards.
 *
 * This is a UX/perf layer only. Real authorization is enforced by Row Level
 * Security in the database; never rely on this alone.
 */
export async function updateSession(request: NextRequest): Promise<NextResponse> {
  // Local mode keeps its session in the browser; there is no server session to check
  // (even when Supabase keys are present but NEXT_PUBLIC_DATA_BACKEND=local forces local mode).
  if (env.backend !== "supabase" || !env.supabaseUrl || !env.supabaseAnonKey) return NextResponse.next({ request });

  let response = NextResponse.next({ request });

  const supabase = createServerClient(env.supabaseUrl, env.supabaseAnonKey, {
    cookies: {
      getAll: () => request.cookies.getAll(),
      setAll: (cookiesToSet) => {
        cookiesToSet.forEach(({ name, value }) => request.cookies.set(name, value));
        response = NextResponse.next({ request });
        cookiesToSet.forEach(({ name, value, options }) =>
          response.cookies.set(name, value, options),
        );
      },
    },
  });

  // Do not run code between createServerClient and getClaims: it validates
  // the JWT and triggers the token refresh that setAll persists.
  const { data } = await supabase.auth.getClaims();
  const isSignedIn = Boolean(data?.claims);
  const { pathname, search } = request.nextUrl;

  const isProtected = PROTECTED_PREFIXES.some((prefix) => matchesPath(pathname, prefix));
  if (isProtected && !isSignedIn) {
    const url = request.nextUrl.clone();
    url.pathname = ROUTES.login;
    url.search = `?next=${encodeURIComponent(pathname + search)}`;
    return NextResponse.redirect(url);
  }

  const isAuthOnly = AUTH_ONLY_PATHS.some((path) => matchesPath(pathname, path));
  if (isAuthOnly && isSignedIn) {
    const url = request.nextUrl.clone();
    url.pathname = ROUTES.overview;
    url.search = "";
    return NextResponse.redirect(url);
  }

  return response;
}
