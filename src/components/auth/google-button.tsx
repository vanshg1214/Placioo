"use client";

import Link from "next/link";
import { useState } from "react";

import { useAuth } from "@/components/providers/auth-provider";
import { Button } from "@/components/ui/button";
import { FormAlert } from "@/components/ui/form-alert";
import { ROUTES } from "@/lib/constants";
import { env } from "@/lib/env";
import { getErrorMessage } from "@/lib/errors";

/** Google's "G" mark, as its sign-in branding guidelines require. */
function GoogleMark() {
  return (
    <svg viewBox="0 0 48 48" aria-hidden className="size-[18px]">
      <path fill="#FFC107" d="M43.6 20.5H42V20H24v8h11.3C33.7 32.7 29.2 36 24 36c-6.6 0-12-5.4-12-12s5.4-12 12-12c3.1 0 5.8 1.2 7.9 3.1l5.7-5.7C34 6.1 29.3 4 24 4 12.9 4 4 12.9 4 24s8.9 20 20 20 20-8.9 20-20c0-1.3-.1-2.4-.4-3.5z" />
      <path fill="#FF3D00" d="m6.3 14.7 6.6 4.8C14.7 15.1 19 12 24 12c3.1 0 5.8 1.2 7.9 3.1l5.7-5.7C34 6.1 29.3 4 24 4 16.3 4 9.7 8.3 6.3 14.7z" />
      <path fill="#4CAF50" d="M24 44c5.2 0 9.9-2 13.4-5.2l-6.2-5.2C29.2 35.1 26.7 36 24 36c-5.2 0-9.6-3.3-11.3-7.9l-6.5 5C9.5 39.6 16.2 44 24 44z" />
      <path fill="#1976D2" d="M43.6 20.5H42V20H24v8h11.3c-.8 2.2-2.2 4.2-4.1 5.6l6.2 5.2C37 39.2 44 34 44 24c0-1.3-.1-2.4-.4-3.5z" />
    </svg>
  );
}

/** Whether Google sign-in is offered (configured, and the Supabase backend is in use). */
export function useGoogleSignInAvailable(): boolean {
  const { backendKind } = useAuth();
  return env.googleAuthEnabled && backendKind === "supabase";
}

interface GoogleSignInProps {
  /** Where to land after signing in (a safe local path). */
  next: string;
}

/**
 * "Continue with Google", the terms notice that goes with it (continuing
 * creates an account on first use) and an "or" divider for the email form below.
 */
export function GoogleSignIn({ next }: GoogleSignInProps) {
  const { auth } = useAuth();
  const [pending, setPending] = useState(false);
  const [error, setError] = useState<string | null>(null);

  async function handleClick() {
    setError(null);
    setPending(true);
    try {
      // Navigates away to Google on success.
      await auth.signInWithGoogle(next);
    } catch (cause) {
      setError(getErrorMessage(cause));
      setPending(false);
    }
  }

  return (
    <div className="space-y-4">
      {error && <FormAlert>{error}</FormAlert>}
      <Button type="button" variant="outline" size="lg" className="h-12 w-full gap-3 rounded-xl text-[0.9375rem] font-semibold" onClick={handleClick} disabled={pending}>
        <GoogleMark />
        {pending ? "Opening Google…" : "Continue with Google"}
      </Button>
      <p className="text-center text-xs text-muted-foreground">
        By continuing with Google you agree to our{" "}
        <Link href={ROUTES.terms} className="underline hover:text-foreground">
          Terms
        </Link>{" "}
        and{" "}
        <Link href={ROUTES.privacy} className="underline hover:text-foreground">
          Privacy Policy
        </Link>
        .
      </p>
      <div className="flex items-center gap-3 text-[0.7rem] font-medium tracking-[0.08em] text-muted-foreground uppercase" role="separator">
        <span className="h-px flex-1 bg-border" />
        or continue with email
        <span className="h-px flex-1 bg-border" />
      </div>
    </div>
  );
}
