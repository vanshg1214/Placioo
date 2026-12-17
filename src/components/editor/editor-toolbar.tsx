"use client";

import { ArrowLeft, Ellipsis, Keyboard, Redo2, RotateCcw, Undo2 } from "lucide-react";
import Link from "next/link";
import { toast } from "sonner";
import { useStore } from "zustand";

import {
  DropdownMenu,
  DropdownMenuContent,
  DropdownMenuItem,
  DropdownMenuSeparator,
  DropdownMenuTrigger,
} from "@/components/ui/dropdown-menu";
import { Tooltip } from "@/components/ui/tooltip";
import type { SaveStatus } from "@/lib/editor/autosave";
import { createDefaultConfig } from "@/lib/editor/schema";
import { cn } from "@/lib/utils";
import { useEditorApi } from "./editor-context";
import { SaveIndicator } from "./save-indicator";

interface EditorToolbarProps {
  projectName: string | null;
  productName: string;
  backHref: string;
  status: SaveStatus;
  onRetrySave: () => void;
  onShowShortcuts: () => void;
}

/** Icon button for the dark editor frame. */
export const FRAME_ICON_BUTTON =
  "flex size-10 items-center justify-center rounded-lg text-studio-muted outline-none transition-colors hover:bg-studio-hover hover:text-studio-foreground focus-visible:ring-2 focus-visible:ring-brand disabled:pointer-events-none disabled:opacity-35 [&_svg]:size-5";

export function EditorToolbar({ projectName, productName, backHref, status, onRetrySave, onShowShortcuts }: EditorToolbarProps) {
  const { store, replace, undo, redo } = useEditorApi();
  const canUndo = useStore(store, (state) => state.past.length > 0);
  const canRedo = useStore(store, (state) => state.future.length > 0);

  function resetAll() {
    // Resets everything (look, materials, placement, camera) as ONE undo step, so nothing is ever lost.
    replace(createDefaultConfig());
    toast.success("All edits reset", { description: "Press Undo to bring them back.", action: { label: "Undo", onClick: undo } });
  }

  return (
    <header className="flex h-[4.25rem] shrink-0 items-center gap-2.5 bg-studio px-3 text-studio-foreground sm:px-4">
      <Tooltip content="Back to products" side="bottom">
        <Link href={backHref} aria-label="Back to products" className={FRAME_ICON_BUTTON}>
          <ArrowLeft />
        </Link>
      </Tooltip>

      <nav aria-label="Breadcrumb" className="flex min-w-0 flex-1 items-center gap-2.5 pl-1.5 text-[0.9375rem]">
        {projectName && (
          <>
            <Link
              href={backHref}
              className="hidden max-w-[14rem] truncate text-studio-muted transition-colors hover:text-studio-foreground md:inline"
            >
              {projectName}
            </Link>
            <span className="hidden text-[#55565c] md:inline" aria-hidden>
              /
            </span>
          </>
        )}
        <h1 className="truncate text-[0.9375rem] font-medium text-studio-foreground">{productName}</h1>
      </nav>

      <SaveIndicator status={status} onRetry={onRetrySave} />

      <div className="mx-1.5 hidden h-6 w-px bg-studio-border sm:block" aria-hidden />

      <div className="flex items-center">
        <Tooltip content="Undo" shortcut="Ctrl Z" side="bottom">
          <button type="button" onClick={undo} disabled={!canUndo} aria-label="Undo" className={FRAME_ICON_BUTTON}>
            <Undo2 />
          </button>
        </Tooltip>
        <Tooltip content="Redo" shortcut="Ctrl ⇧ Z" side="bottom">
          <button type="button" onClick={redo} disabled={!canRedo} aria-label="Redo" className={FRAME_ICON_BUTTON}>
            <Redo2 />
          </button>
        </Tooltip>
        <DropdownMenu>
          <DropdownMenuTrigger render={<button type="button" aria-label="More options" className={FRAME_ICON_BUTTON} />}>
            <Ellipsis />
          </DropdownMenuTrigger>
          <DropdownMenuContent align="end" className="w-56">
            <DropdownMenuItem onClick={onShowShortcuts}>
              <Keyboard /> Keyboard shortcuts
            </DropdownMenuItem>
            <DropdownMenuSeparator />
            <DropdownMenuItem variant="destructive" onClick={resetAll}>
              <RotateCcw /> Reset all edits
            </DropdownMenuItem>
          </DropdownMenuContent>
        </DropdownMenu>
      </div>

      <Link
        href={backHref}
        className={cn(
          "ml-1.5 inline-flex h-10 items-center rounded-lg bg-white px-5 text-sm font-semibold text-[#111113] outline-none transition-colors hover:bg-[#e9e9ec] focus-visible:ring-2 focus-visible:ring-brand focus-visible:ring-offset-2 focus-visible:ring-offset-studio",
        )}
      >
        Done
      </Link>
    </header>
  );
}
