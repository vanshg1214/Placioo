import Link from "next/link";

import { APP_NAME } from "@/lib/constants";
import { cn } from "@/lib/utils";

interface LogoProps {
  href?: string;
  className?: string;
  /** Wordmark colour follows the surface: dark text by default, white on dark panels. */
  tone?: "default" | "inverted";
}

/**
 * The product wordmark. Text only until there is a designed logo: when one
 * exists, add it here and every page picks it up.
 */
export function Logo({ href = "/", className, tone = "default" }: LogoProps) {
  return (
    <Link
      href={href}
      className={cn(
        "inline-flex items-center rounded-md text-[1.25rem] leading-none font-bold tracking-[-0.04em] whitespace-nowrap outline-none focus-visible:ring-3 focus-visible:ring-ring/50",
        tone === "inverted" ? "text-white" : "text-foreground",
        className,
      )}
    >
      {APP_NAME}
    </Link>
  );
}
