import { ShieldCheck } from "lucide-react";

import { AuthNav } from "@/components/auth/auth-nav";
import { AuthShowcase } from "@/components/auth/auth-showcase";
import { APP_NAME } from "@/lib/constants";

export default function AuthLayout({ children }: { children: React.ReactNode }) {
  return (
    <div className="flex min-h-screen flex-col bg-background">
      <AuthNav />

      <div className="grid flex-1 lg:grid-cols-[minmax(0,1fr)_minmax(0,1.12fr)]">
        <div className="relative flex flex-col px-6 sm:px-10">
          

          <main className="relative flex flex-1 items-center justify-center py-12">{children}</main>

          <footer className="relative flex flex-wrap items-center justify-between gap-x-6 gap-y-2 py-5 text-xs text-muted-foreground">
            <p>
              © {new Date().getFullYear()} {APP_NAME}
            </p>
            <p className="inline-flex items-center gap-1.5">
              <ShieldCheck className="size-3.5" aria-hidden />
              Secure sign-in · encrypted in transit
            </p>
          </footer>
        </div>

        <div className="hidden p-3 pl-0 lg:block">
          <AuthShowcase />
        </div>
      </div>
    </div>
  );
}
