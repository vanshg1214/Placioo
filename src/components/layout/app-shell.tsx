"use client";

import { Dialog as DialogPrimitive } from "@base-ui/react/dialog";
import { HardDrive, Menu, X } from "lucide-react";
import { useState } from "react";

import { useAuth } from "@/components/providers/auth-provider";
import { Button } from "@/components/ui/button";
import { ROUTES } from "@/lib/constants";
import { Logo } from "./logo";
import { SidebarNav } from "./sidebar-nav";
import { UserMenu } from "./user-menu";

/** Shown in local mode so nobody mistakes browser storage for the real backend. */
function LocalModeNotice() {
  return (
    <div
      className="flex items-start gap-2.5 rounded-xl border border-white/10 bg-white/[0.03] p-3 text-xs leading-relaxed text-white/55"
      title="Data is stored in this browser only. Add Supabase credentials to .env.local for the real backend."
    >
      <HardDrive className="mt-px size-3.5 shrink-0 text-[#fbbf24]" aria-hidden />
      <span>
        <span className="font-medium text-white/85">Local dev mode</span>
        <br />
        Data stays in this browser.
      </span>
    </div>
  );
}

/** Sidebar contents, shared by the desktop rail and the mobile drawer. */
function SidebarBody({ onNavigate, header }: { onNavigate?: () => void; header: React.ReactNode }) {
  const { backendKind } = useAuth();
  return (
    <>
      {header}
      <div className="mt-8 flex-1 overflow-y-auto px-3">
        <SidebarNav onNavigate={onNavigate} />
      </div>
      <div className="space-y-3 border-t border-white/[0.08] p-3">
        {backendKind === "local" && <LocalModeNotice />}
        <UserMenu variant="sidebar" />
      </div>
    </>
  );
}

/** Authenticated application frame: dark sidebar (desktop), drawer + top bar (mobile), content canvas. */
export function AppShell({ children }: { children: React.ReactNode }) {
  const [mobileOpen, setMobileOpen] = useState(false);

  return (
    <div className="min-h-screen bg-[#f7f7f8]">
      <aside className="fixed inset-y-0 left-0 z-30 hidden w-[17rem] flex-col bg-sidebar pt-6 lg:flex">
        <SidebarBody header={<Logo href={ROUTES.overview} tone="inverted" className="mx-6" />} />
      </aside>

      <DialogPrimitive.Root open={mobileOpen} onOpenChange={setMobileOpen}>
        <DialogPrimitive.Portal>
          <DialogPrimitive.Backdrop className="fixed inset-0 z-40 bg-black/50 backdrop-blur-sm duration-150 data-open:animate-in data-open:fade-in-0 data-closed:animate-out data-closed:fade-out-0 lg:hidden" />
          <DialogPrimitive.Popup className="fixed inset-y-0 left-0 z-50 flex w-72 max-w-[85vw] flex-col bg-sidebar pt-5 shadow-2xl outline-none duration-200 data-open:animate-in data-open:slide-in-from-left data-closed:animate-out data-closed:slide-out-to-left lg:hidden">
            <DialogPrimitive.Title className="sr-only">Navigation</DialogPrimitive.Title>
            <SidebarBody
              onNavigate={() => setMobileOpen(false)}
              header={
                <div className="flex items-center justify-between px-6">
                  <Logo href={ROUTES.overview} tone="inverted" />
                  <DialogPrimitive.Close
                    aria-label="Close navigation"
                    render={<Button variant="ghost" size="icon" className="text-white/70 hover:bg-white/10 hover:text-white" />}
                  >
                    <X />
                  </DialogPrimitive.Close>
                </div>
              }
            />
          </DialogPrimitive.Popup>
        </DialogPrimitive.Portal>
      </DialogPrimitive.Root>

      <div className="lg:pl-[17rem]">
        <header className="sticky top-0 z-20 flex h-14 items-center justify-between gap-3 border-b bg-white/85 px-4 backdrop-blur-md sm:px-6 lg:hidden">
          <div className="flex items-center gap-2">
            <Button variant="ghost" size="icon" aria-label="Open navigation" onClick={() => setMobileOpen(true)}>
              <Menu />
            </Button>
            <Logo href={ROUTES.overview} className="text-lg" />
          </div>
          <UserMenu />
        </header>

        <main className="mx-auto w-full max-w-[90rem] px-4 py-8 sm:px-8 lg:px-10 lg:py-10">{children}</main>
      </div>
    </div>
  );
}
