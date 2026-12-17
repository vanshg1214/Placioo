/**
 * Public (browser-safe) environment configuration.
 *
 * Next.js only inlines `process.env.NEXT_PUBLIC_*` when accessed with a
 * literal property name, so each variable is read explicitly here.
 *
 * Server-only secrets (e.g. the Supabase service-role key) must NEVER be
 * read in this file — it is imported by client code.
 */

export type DataBackendKind = "supabase" | "local";

const supabaseUrl = process.env.NEXT_PUBLIC_SUPABASE_URL?.trim() || undefined;
const supabaseAnonKey =
  process.env.NEXT_PUBLIC_SUPABASE_ANON_KEY?.trim() || undefined;
const requestedBackend = process.env.NEXT_PUBLIC_DATA_BACKEND?.trim();

function resolveBackend(): DataBackendKind {
  if (requestedBackend === "local") return "local";

  if (requestedBackend === "supabase") {
    if (!supabaseUrl || !supabaseAnonKey) {
      throw new Error(
        "NEXT_PUBLIC_DATA_BACKEND=supabase requires NEXT_PUBLIC_SUPABASE_URL and NEXT_PUBLIC_SUPABASE_ANON_KEY. See .env.example.",
      );
    }
    return "supabase";
  }

  if (requestedBackend) {
    throw new Error(
      `Invalid NEXT_PUBLIC_DATA_BACKEND "${requestedBackend}". Expected "supabase" or "local".`,
    );
  }

  // Unset: use Supabase when configured, otherwise fall back to local mode.
  return supabaseUrl && supabaseAnonKey ? "supabase" : "local";
}

export const env = {
  backend: resolveBackend(),
  supabaseUrl,
  supabaseAnonKey,
  siteUrl: process.env.NEXT_PUBLIC_SITE_URL?.trim() || undefined,
  /** Show "Continue with Google". Turn on only after enabling Google in Supabase Auth. */
  googleAuthEnabled: process.env.NEXT_PUBLIC_AUTH_GOOGLE?.trim() === "true",
  /** Cloudflare Turnstile site key. When set, sign-up, sign-in and reset forms show a CAPTCHA. */
  turnstileSiteKey: process.env.NEXT_PUBLIC_TURNSTILE_SITE_KEY?.trim() || undefined,
} as const;

export const isLocalBackend = env.backend === "local";
