import Link from "next/link";

import { Logo } from "@/components/layout/logo";
import { APP_NAME, ROUTES } from "@/lib/constants";

interface LegalPageProps {
  title: string;
  /** What the final document must cover; shown until the real text replaces this page. */
  mustCover: string[];
}

/**
 * Placeholder for a legal page. Sign-up links here and records acceptance, so
 * the real text MUST replace this before launch.
 */
export function LegalPage({ title, mustCover }: LegalPageProps) {
  return (
    <div className="mx-auto min-h-screen max-w-2xl px-6 py-10">
      <Logo href={ROUTES.home} />
      <h1 className="mt-10 text-3xl font-semibold tracking-tight">{title}</h1>
      <p className="mt-2 text-sm text-muted-foreground">{APP_NAME}</p>

      <div role="note" className="mt-8 rounded-2xl border border-amber-300 bg-amber-50 p-5 text-sm text-amber-950">
        <p className="font-semibold">This document hasn&apos;t been published yet.</p>
        <p className="mt-1">
          The final text is being prepared. It will cover:
        </p>
        <ul className="mt-2 list-disc space-y-1 pl-5">
          {mustCover.map((item) => (
            <li key={item}>{item}</li>
          ))}
        </ul>
      </div>

      <p className="mt-10 text-sm">
        <Link href={ROUTES.signup} className="font-medium text-primary hover:underline">
          Back to sign-up
        </Link>
      </p>
    </div>
  );
}
