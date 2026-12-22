"use client";

import { useState } from "react";

import { Input } from "@/components/ui/input";
import { Label } from "@/components/ui/label";
import { STORE_PLATFORMS, STORE_SHOWS, storeGuide, type StorePlatform, type StoreShow } from "@/lib/share/store-install";
import { cn } from "@/lib/utils";
import { ColorField } from "./controls";
import { CopyCode } from "./copy-field";

/**
 * Setting up a whole online store once (see lib/share/store-install). Shown to
 * the agency on the brand's Share tab and to the brand on its delivery page.
 */
export function StoreSetup({ origin, brand, arLabel }: { origin: string; brand: string; arLabel: string }) {
  const [platform, setPlatform] = useState<StorePlatform>("shopify");
  const [show, setShow] = useState<StoreShow>("button");
  const [style, setStyle] = useState({ label: arLabel, color: "#18181b" });
  const guide = storeGuide(platform, show, { origin, brand, style });

  return (
    <div className="space-y-5">
      <div>
        <p className="mb-2 text-sm font-medium">What should product pages show?</p>
        <div role="radiogroup" aria-label="What to show" className="grid gap-2 sm:grid-cols-3">
          {STORE_SHOWS.map((option) => (
            <button
              key={option.id}
              type="button"
              role="radio"
              aria-checked={show === option.id}
              onClick={() => setShow(option.id)}
              className={cn(
                "rounded-xl border p-3 text-left outline-none transition-colors focus-visible:ring-3 focus-visible:ring-ring/50",
                show === option.id ? "border-foreground bg-muted/60" : "hover:bg-muted/40",
              )}
            >
              <span className="block text-sm font-semibold">{option.label}</span>
              <span className="mt-0.5 block text-xs leading-relaxed text-muted-foreground">{option.hint}</span>
            </button>
          ))}
        </div>
      </div>

      {show !== "viewer" && (
        <div className="grid gap-3 sm:grid-cols-[1fr_12rem]">
          <div>
            <Label htmlFor="store-label" className="mb-2 block">
              Button text
            </Label>
            <Input id="store-label" value={style.label} maxLength={40} onChange={(event) => setStyle((s) => ({ ...s, label: event.target.value }))} />
          </div>
          <ColorField label="Button colour" value={style.color} onChange={(color) => setStyle((s) => ({ ...s, color }))} />
        </div>
      )}

      <div className="rounded-xl border">
        <div role="tablist" aria-label="Store platform" className="flex gap-1 overflow-x-auto border-b p-1.5">
          {STORE_PLATFORMS.map((option) => (
            <button
              key={option.id}
              type="button"
              role="tab"
              aria-selected={platform === option.id}
              onClick={() => setPlatform(option.id)}
              className={cn(
                "h-8 shrink-0 rounded-md px-3 text-sm font-medium outline-none focus-visible:ring-3 focus-visible:ring-ring/50",
                platform === option.id ? "bg-muted text-foreground" : "text-muted-foreground hover:text-foreground",
              )}
            >
              {option.label}
            </button>
          ))}
        </div>
        <div role="tabpanel" className="space-y-4 p-4 sm:p-5">
          <ol className="space-y-3">
            {guide.steps.map((step, index) => (
              <li key={step} className="flex gap-3 text-sm leading-relaxed">
                <span className="flex size-6 shrink-0 items-center justify-center rounded-full bg-muted text-xs font-semibold">{index + 1}</span>
                <span>{step}</span>
              </li>
            ))}
          </ol>
          {guide.code.map((block) => (
            <CopyCode key={block.label} label={block.label} code={block.code} />
          ))}
          {guide.note && <p className="text-[0.8125rem] leading-relaxed text-muted-foreground">{guide.note}</p>}
        </div>
      </div>
    </div>
  );
}
