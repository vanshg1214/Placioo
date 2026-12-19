import {
  Box,
  Building2,
  LayoutDashboard,
  Settings,
  Share2,
  ShieldCheck,
  type LucideIcon,
} from "lucide-react";

import { ROUTES } from "@/lib/constants";

export interface NavItem {
  label: string;
  href: string;
  icon: LucideIcon;
}

export interface NavGroup {
  label: string;
  items: readonly NavItem[];
}

export const NAV_GROUPS: readonly NavGroup[] = [
  {
    label: "Workspace",
    items: [
      { label: "Overview", href: ROUTES.overview, icon: LayoutDashboard },
      { label: "Brands", href: ROUTES.brands, icon: Building2 },
      { label: "3D Models", href: ROUTES.models, icon: Box },
    ],
  },
  {
    label: "Publish",
    items: [{ label: "Share & embed", href: ROUTES.share, icon: Share2 }],
  },
];

/** Every regular nav item, flattened (for lookups). */
export const NAV_ITEMS: readonly NavItem[] = NAV_GROUPS.flatMap((group) => group.items);

export const SETTINGS_NAV_ITEM: NavItem = { label: "Settings", href: ROUTES.settings, icon: Settings };

/** Shown only to admins. */
export const ADMIN_NAV_ITEM: NavItem = { label: "Admin", href: ROUTES.admin, icon: ShieldCheck };

export function isNavActive(pathname: string, href: string): boolean {
  // Collections live inside brands.
  if (href === ROUTES.brands && pathname.startsWith(`${ROUTES.projects}/`)) return true;
  return pathname === href || pathname.startsWith(`${href}/`);
}
