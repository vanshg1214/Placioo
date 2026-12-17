"use client";

import { Tooltip as TooltipPrimitive } from "@base-ui/react/tooltip";
import type * as React from "react";

import { cn } from "@/lib/utils";

/** Shares one open delay between neighbouring tooltips, so moving along a toolbar feels instant. */
export function TooltipProvider({ delay = 350, ...props }: TooltipPrimitive.Provider.Props) {
  return <TooltipPrimitive.Provider delay={delay} {...props} />;
}

interface TooltipProps {
  /** What the tooltip says. Keep it to a short phrase or one sentence. */
  content: React.ReactNode;
  /** Optional keyboard shortcut, shown dimmed after the text. */
  shortcut?: string;
  side?: TooltipPrimitive.Positioner.Props["side"];
  align?: TooltipPrimitive.Positioner.Props["align"];
  /** The trigger element. It receives hover/focus handlers, so it must accept props and a ref. */
  children: React.ReactElement<Record<string, unknown>>;
  className?: string;
}

/** A small dark label that appears on hover or keyboard focus. */
export function Tooltip({ content, shortcut, side = "top", align = "center", children, className }: TooltipProps) {
  return (
    <TooltipPrimitive.Root>
      <TooltipPrimitive.Trigger render={children} />
      <TooltipPrimitive.Portal>
        <TooltipPrimitive.Positioner side={side} align={align} sideOffset={8} className="z-[60]">
          <TooltipPrimitive.Popup
            className={cn(
              "max-w-64 origin-(--transform-origin) rounded-md bg-[#1c1d21] px-2.5 py-1.5 text-xs leading-snug text-white shadow-[0_4px_16px_rgba(0,0,0,0.18)] transition-[transform,opacity] duration-120 ease-out data-ending-style:scale-[0.97] data-ending-style:opacity-0 data-instant:transition-none data-starting-style:scale-[0.97] data-starting-style:opacity-0",
              className,
            )}
          >
            {content}
            {shortcut && <kbd className="ml-2 font-sans text-white/50">{shortcut}</kbd>}
          </TooltipPrimitive.Popup>
        </TooltipPrimitive.Positioner>
      </TooltipPrimitive.Portal>
    </TooltipPrimitive.Root>
  );
}
