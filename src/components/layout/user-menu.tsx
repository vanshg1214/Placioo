"use client";

import { ChevronsUpDown, LogOut, Settings } from "lucide-react";
import { useRouter } from "next/navigation";
import { toast } from "sonner";

import { useAuth } from "@/components/providers/auth-provider";
import {
  DropdownMenu,
  DropdownMenuContent,
  DropdownMenuGroup,
  DropdownMenuItem,
  DropdownMenuLabel,
  DropdownMenuSeparator,
  DropdownMenuTrigger,
} from "@/components/ui/dropdown-menu";
import { ROUTES } from "@/lib/constants";
import { getErrorMessage } from "@/lib/errors";
import { cn } from "@/lib/utils";
import { getInitials } from "@/lib/utils/format";

function Avatar({ name, className }: { name: string; className?: string }) {
  return (
    <span
      aria-hidden
      className={cn(
        "flex size-8 shrink-0 items-center justify-center rounded-full bg-[#2a2a30] text-[0.7rem] font-semibold text-white ring-1 ring-white/10",
        className,
      )}
    >
      {getInitials(name)}
    </span>
  );
}

interface UserMenuProps {
  /** "sidebar": a full-width account row on the dark sidebar. "compact": just the avatar. */
  variant?: "sidebar" | "compact";
}

export function UserMenu({ variant = "compact" }: UserMenuProps) {
  const { user, auth } = useAuth();
  const router = useRouter();

  if (!user) return null;

  const displayName = user.fullName ?? user.email;

  async function handleSignOut() {
    try {
      await auth.signOut();
      router.replace(ROUTES.login);
    } catch (error) {
      toast.error(getErrorMessage(error));
    }
  }

  return (
    <DropdownMenu>
      {variant === "sidebar" ? (
        <DropdownMenuTrigger
          aria-label="Account menu"
          className="flex w-full items-center gap-3 rounded-xl p-2 text-left transition-colors outline-none hover:bg-white/[0.06] focus-visible:ring-2 focus-visible:ring-brand data-[popup-open]:bg-white/[0.06]"
        >
          <Avatar name={displayName} />
          <span className="min-w-0 flex-1">
            <span className="block truncate text-sm font-medium text-white">{displayName}</span>
            {user.fullName && <span className="block truncate text-xs text-white/45">{user.email}</span>}
          </span>
          <ChevronsUpDown className="size-4 shrink-0 text-white/40" aria-hidden />
        </DropdownMenuTrigger>
      ) : (
        <DropdownMenuTrigger
          aria-label="Account menu"
          className="rounded-full outline-none focus-visible:ring-3 focus-visible:ring-ring/50"
        >
          <Avatar name={displayName} />
        </DropdownMenuTrigger>
      )}
      <DropdownMenuContent align={variant === "sidebar" ? "start" : "end"} side={variant === "sidebar" ? "top" : "bottom"} className="w-60">
        {/* Base UI requires labels to live inside a group. */}
        <DropdownMenuGroup>
          <DropdownMenuLabel className="flex flex-col gap-0.5 py-2">
            <span className="truncate text-sm font-semibold text-foreground">{displayName}</span>
            {user.fullName && (
              <span className="truncate text-xs font-normal text-muted-foreground">{user.email}</span>
            )}
          </DropdownMenuLabel>
        </DropdownMenuGroup>
        <DropdownMenuSeparator />
        <DropdownMenuItem onClick={() => router.push(ROUTES.settings)}>
          <Settings /> Settings
        </DropdownMenuItem>
        <DropdownMenuItem onClick={handleSignOut}>
          <LogOut /> Sign out
        </DropdownMenuItem>
      </DropdownMenuContent>
    </DropdownMenu>
  );
}
