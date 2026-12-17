"use client";

import Link from "next/link";
import { usePathname } from "next/navigation";

import { useIsAdmin } from "@/hooks/use-admin";
import { cn } from "@/lib/utils";
import { ADMIN_NAV_ITEM, isNavActive, NAV_GROUPS, SETTINGS_NAV_ITEM, type NavItem } from "./nav-items";

interface SidebarNavProps {
  /** Called after a link is chosen (used to close the mobile drawer). */
  onNavigate?: () => void;
}

function NavLink({ item, active, onNavigate }: { item: NavItem; active: boolean; onNavigate?: () => void }) {
  const { label, href, icon: Icon } = item;
  return (
    <Link
      href={href}
      onClick={onNavigate}
      aria-current={active ? "page" : undefined}
      className={cn(
        "group/nav relative flex h-10 items-center gap-3 rounded-md px-3 text-[0.9375rem] font-medium transition-colors outline-none focus-visible:ring-2 focus-visible:ring-brand",
        active ? "bg-white/[0.09] text-white" : "text-white/60 hover:bg-white/[0.05] hover:text-white",
      )}
    >
      <Icon
        className={cn("size-[18px] shrink-0", active ? "text-white" : "text-white/45 group-hover/nav:text-white/80")}
        aria-hidden
      />
      {label}
    </Link>
  );
}

export function SidebarNav({ onNavigate }: SidebarNavProps) {
  const pathname = usePathname();
  const isAdmin = useIsAdmin();
  const account = isAdmin ? [SETTINGS_NAV_ITEM, ADMIN_NAV_ITEM] : [SETTINGS_NAV_ITEM];
  const groups = [...NAV_GROUPS, { label: "Account", items: account }];

  return (
    <nav aria-label="Main" className="flex flex-col gap-7">
      {groups.map((group) => (
        <div key={group.label}>
          <p className="mb-2 px-3 text-xs font-medium text-white/40">
            {group.label}
          </p>
          <div className="flex flex-col gap-0.5">
            {group.items.map((item) => (
              <NavLink key={item.href} item={item} active={isNavActive(pathname, item.href)} onNavigate={onNavigate} />
            ))}
          </div>
        </div>
      ))}
    </nav>
  );
}
