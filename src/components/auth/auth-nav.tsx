"use client";

import { ArrowRight } from "lucide-react";
import Link from "next/link";
import { usePathname } from "next/navigation";

import { Logo } from "@/components/layout/logo";
import { buttonVariants } from "@/components/ui/button";
import { APP_NAME, ROUTES } from "@/lib/constants";
import { cn } from "@/lib/utils";

/** The other auth page a visitor most likely wants from here. */
function switchFor(pathname: string) {
  if (pathname.startsWith(ROUTES.signup)) {
    return { prompt: "Already have an account?", label: "Sign in", href: ROUTES.login };
  }
  if (pathname.startsWith(ROUTES.login)) {
    return { prompt: `New to ${APP_NAME}?`, label: "Create account", href: ROUTES.signup };
  }
  return { prompt: "Remembered it?", label: "Sign in", href: ROUTES.login };
}

export function AuthNav() {
  const pathname = usePathname();
  const target = switchFor(pathname);

  return (
    <header className="sticky top-0 z-30 border-b border-border/70 bg-background/80 backdrop-blur-md supports-[backdrop-filter]:bg-background/70">
      <nav aria-label="Main" className="flex h-16 items-center justify-between gap-4 px-5 sm:px-8">
        <Logo href={ROUTES.login} />

        <div className="flex items-center gap-1 sm:gap-2">
          <Link
            href={ROUTES.terms}
            className="hidden rounded-md px-3 py-2 text-sm text-muted-foreground transition-colors hover:text-foreground md:inline-flex"
          >
            Terms
          </Link>
          <Link
            href={ROUTES.privacy}
            className="hidden rounded-md px-3 py-2 text-sm text-muted-foreground transition-colors hover:text-foreground md:inline-flex"
          >
            Privacy
          </Link>
          <span aria-hidden className="mx-2 hidden h-5 w-px bg-border md:block" />
          <span className="hidden text-sm text-muted-foreground sm:inline">{target.prompt}</span>
          <Link
            href={target.href}
            className={cn(
              buttonVariants({ variant: "outline" }),
              "group/cta ml-1 h-9 gap-1.5 rounded-full px-3.5 font-medium sm:px-4",
            )}
          >
            {target.label}
            <ArrowRight className="size-3.5 transition-transform group-hover/cta:translate-x-0.5" />
          </Link>
        </div>
      </nav>
    </header>
  );
}
