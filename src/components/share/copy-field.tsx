"use client";

import { Check, Copy } from "lucide-react";
import { useState } from "react";
import { toast } from "sonner";

import { Button } from "@/components/ui/button";
import { cn } from "@/lib/utils";

export async function copyText(text: string): Promise<boolean> {
  try {
    await navigator.clipboard.writeText(text);
    return true;
  } catch {
    toast.error("Couldn't copy. Select the text and copy it manually.");
    return false;
  }
}

/** Remembers a successful copy for two seconds, for a "Copied" state. */
export function useCopied() {
  const [copied, setCopied] = useState(false);
  async function copy(text: string) {
    if (await copyText(text)) {
      setCopied(true);
      setTimeout(() => setCopied(false), 2000);
    }
  }
  return { copied, copy };
}

/** A link on one line, with Copy. */
export function CopyLink({ value, className }: { value: string; className?: string }) {
  const { copied, copy } = useCopied();
  return (
    <div className={cn("flex min-w-0 items-center gap-2", className)}>
      <input
        readOnly
        value={value}
        aria-label="Link"
        onFocus={(event) => event.currentTarget.select()}
        className="h-9 min-w-0 flex-1 rounded-lg border border-input bg-muted/40 px-3 font-mono text-[0.8125rem] text-foreground outline-none focus-visible:border-ring focus-visible:ring-3 focus-visible:ring-ring/50"
      />
      <Button variant="outline" onClick={() => copy(value)} className="shrink-0">
        {copied ? <Check /> : <Copy />}
        {copied ? "Copied" : "Copy link"}
      </Button>
    </div>
  );
}

/** A block of code to paste into a website, with Copy. */
export function CopyCode({ code, label }: { code: string; label: string }) {
  const { copied, copy } = useCopied();
  return (
    <div className="min-w-0 overflow-hidden rounded-xl border bg-[#141416]">
      <div className="flex items-center justify-between gap-3 border-b border-white/10 py-1.5 pr-1.5 pl-3.5">
        <span className="text-xs font-medium text-white/60">{label}</span>
        <Button
          size="sm"
          variant="ghost"
          onClick={() => copy(code)}
          className="text-white/85 hover:bg-white/10 hover:text-white"
        >
          {copied ? <Check /> : <Copy />}
          {copied ? "Copied" : "Copy code"}
        </Button>
      </div>
      <pre className="overflow-x-auto p-3.5 font-mono text-[0.75rem] leading-relaxed whitespace-pre text-[#e4e4e7]">
        <code>{code}</code>
      </pre>
    </div>
  );
}
