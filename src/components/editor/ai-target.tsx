"use client";

import { Box, Check, ChevronDown, X } from "lucide-react";

import { DropdownMenu, DropdownMenuContent, DropdownMenuItem, DropdownMenuSeparator, DropdownMenuTrigger } from "@/components/ui/dropdown-menu";
import { cn } from "@/lib/utils";
import { useEditorApi, useScene } from "./editor-context";

/** The part an AI request is limited to: the part selected in the editor, or null for the whole model. */
export function useAiTarget() {
  const entries = useScene((state) => state.entries);
  const selectedKey = useScene((state) => state.selectedMaterialKey);
  return entries.find((entry) => entry.key === selectedKey) ?? null;
}

/**
 * Shows what an AI request will change, and lets the user narrow it to one part.
 * Shared by the floating prompt bar and the assistant panel, so both always agree.
 */
export function AiTargetPicker({ disabled, compact, className }: { disabled?: boolean; compact?: boolean; className?: string }) {
  const { bridge } = useEditorApi();
  const entries = useScene((state) => state.entries);
  const target = useAiTarget();
  if (entries.length < 2) return null;

  return (
    <div
      className={cn(
        "flex h-7 max-w-[12rem] shrink-0 items-center rounded-md text-xs font-medium",
        target ? "bg-brand-soft text-brand-foreground" : "bg-secondary text-[#55555c]",
        className,
      )}
    >
      <DropdownMenu>
        <DropdownMenuTrigger
          disabled={disabled}
          render={
            <button
              type="button"
              aria-label={target ? `Applies to ${target.name}. Change` : "Applies to the whole model. Change"}
              className="flex h-full min-w-0 items-center gap-1.5 rounded-md pr-1.5 pl-2 outline-none focus-visible:ring-2 focus-visible:ring-brand disabled:opacity-50"
            />
          }
        >
          <Box className="size-3.5 shrink-0" aria-hidden />
          <span className={cn("truncate", compact && !target && "sr-only sm:not-sr-only")}>{target ? target.name : "Whole model"}</span>
          {!target && <ChevronDown className="size-3 shrink-0 opacity-60" aria-hidden />}
        </DropdownMenuTrigger>
        <DropdownMenuContent side="top" align="start" className="w-60">
          <DropdownMenuItem onClick={() => bridge.getState().selectMaterial(null)}>
            <span className="flex-1">Whole model</span>
            {!target && <Check aria-hidden />}
          </DropdownMenuItem>
          <DropdownMenuSeparator />
          {entries.map((entry) => (
            <DropdownMenuItem key={entry.key} onClick={() => bridge.getState().selectMaterial(entry.key)}>
              <span className="flex-1 truncate">Only {entry.name}</span>
              {target?.key === entry.key && <Check aria-hidden />}
            </DropdownMenuItem>
          ))}
        </DropdownMenuContent>
      </DropdownMenu>
      {target && (
        <button
          type="button"
          disabled={disabled}
          onClick={() => bridge.getState().selectMaterial(null)}
          aria-label="Apply to the whole model instead"
          className="mr-0.5 flex size-5 shrink-0 items-center justify-center rounded hover:bg-brand/10"
        >
          <X className="size-3" aria-hidden />
        </button>
      )}
    </div>
  );
}
