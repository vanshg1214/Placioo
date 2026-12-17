/**
 * Validates a user-supplied post-login redirect target.
 * Only same-origin relative paths are allowed, which prevents open-redirect
 * attacks such as `?next=https://evil.example` or `?next=//evil.example`.
 */
export function safeRedirectPath(
  candidate: string | null | undefined,
  fallback: string,
): string {
  if (!candidate) return fallback;
  if (!candidate.startsWith("/")) return fallback;
  if (candidate.startsWith("//") || candidate.startsWith("/\\")) return fallback;
  return candidate;
}
