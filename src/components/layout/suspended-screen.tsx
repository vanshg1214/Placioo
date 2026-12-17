"use client";

import { ShieldAlert } from "lucide-react";
import { useRouter } from "next/navigation";

import { useAuth } from "@/components/providers/auth-provider";
import { Button } from "@/components/ui/button";
import { ROUTES } from "@/lib/constants";
import { Logo } from "./logo";

/**
 * Shown instead of the app to a suspended account. The database already
 * refuses its data and takes its sites offline; this explains why.
 */
export function SuspendedScreen() {
  const { user, auth } = useAuth();
  const router = useRouter();

  async function handleSignOut() {
    await auth.signOut().catch(() => undefined);
    router.replace(ROUTES.login);
  }

  return (
    <div className="flex min-h-screen flex-col items-center justify-center px-6 py-12">
      <Logo />
      <div className="mt-10 w-full max-w-md rounded-2xl border bg-card p-8 text-center">
        <span className="mx-auto flex size-12 items-center justify-center rounded-xl bg-destructive/10 text-destructive">
          <ShieldAlert className="size-6" aria-hidden />
        </span>
        <h1 className="mt-4 text-xl font-semibold">Your account is suspended</h1>
        <p className="mt-2 text-sm text-muted-foreground">
          You can&apos;t open your projects, and your public links are offline, until an
          administrator reactivates the account.
        </p>
        {user?.suspendedReason && (
          <p className="mt-4 rounded-xl bg-muted px-4 py-3 text-left text-sm">
            <span className="font-medium">Reason:</span> {user.suspendedReason}
          </p>
        )}
        <p className="mt-4 text-sm text-muted-foreground">
          Think this is a mistake? Reply to any email from us or contact support from{" "}
          <span className="font-medium text-foreground">{user?.email}</span>.
        </p>
        <Button variant="outline" className="mt-6" onClick={handleSignOut}>
          Sign out
        </Button>
      </div>
    </div>
  );
}
