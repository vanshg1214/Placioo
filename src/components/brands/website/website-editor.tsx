"use client";

import { ExternalLink, Monitor, Smartphone, Undo2 } from "lucide-react";
import { useEffect, useMemo, useRef, useState } from "react";
import { toast } from "sonner";

import { BrandSiteView } from "@/components/brand-site/brand-site-view";
import { QueryError } from "@/components/layout/query-error";
import { Button } from "@/components/ui/button";
import { Skeleton } from "@/components/ui/skeleton";
import { useBrand, useSaveBrandSite } from "@/hooks/use-brands";
import { useLiveBrandSite } from "@/hooks/use-catalog";
import { useProjects } from "@/hooks/use-projects";
import { orderCollections, parseBrandSiteConfig, type BrandSiteConfig } from "@/lib/brand-site/schema";
import type { BrandSite } from "@/lib/catalog/snapshot";
import { PUBLIC_ROUTES } from "@/lib/constants";
import { cn } from "@/lib/utils";
import type { Brand } from "@/types/domain";
import { WebsiteChat } from "./website-chat";
import { WebsiteControls } from "./website-controls";

/** The brand's Website tab: loads the brand and its live collections, then the editor. */
export function BrandWebsiteEditor({ brandId }: { brandId: string }) {
  const brand = useBrand(brandId);
  const live = useLiveBrandSite(brand.data?.slug ?? null);
  const projects = useProjects();

  const error = brand.error ?? live.error ?? projects.error;
  if (error) return <QueryError error={error} onRetry={() => void Promise.all([brand.refetch(), live.refetch(), projects.refetch()])} />;
  if (!brand.data || live.isPending || projects.isPending) {
    return (
      <div className="grid gap-5 lg:grid-cols-[22rem_1fr]">
        <Skeleton className="h-[32rem] rounded-xl" />
        <Skeleton className="h-[32rem] rounded-xl" />
      </div>
    );
  }

  const notLive = (projects.data ?? []).filter((p) => p.brandId === brandId && p.status !== "published").length;
  return <Editor brand={brand.data} live={live.data ?? null} notLive={notLive} />;
}

export type ChatMessage = { role: "owner" | "assistant"; text: string; failed?: boolean };

const sameSettings = (a: BrandSiteConfig, b: BrandSiteConfig) => JSON.stringify(a) === JSON.stringify(b);

function Editor({ brand, live, notLive }: { brand: Brand; live: BrandSite | null; notLive: number }) {
  const save = useSaveBrandSite();
  const [draft, setDraft] = useState<BrandSiteConfig>(brand.site);
  const [past, setPast] = useState<BrandSiteConfig[]>([]);
  const [panel, setPanel] = useState<"chat" | "edit">("chat");
  const [device, setDevice] = useState<"desktop" | "phone">("desktop");
  const lastManualEdit = useRef(0);
  const dirty = !sameSettings(parseBrandSiteConfig(draft), brand.site);

  // The preview uses the brand's current name and the draft settings over its live collections.
  const site = useMemo<BrandSite>(
    () => ({
      brand: { slug: brand.slug, name: brand.name, description: brand.description, site: draft },
      collections: live?.collections ?? [],
    }),
    [brand, live, draft],
  );
  /** Every live collection in website order, hidden ones included: what the chat and the controls list. */
  const collections = useMemo(
    () => orderCollections(site.collections, { ...draft, hiddenCollections: [] }, (c) => c.site.slug),
    [site.collections, draft],
  );

  useEffect(() => {
    if (!dirty) return;
    const warn = (event: BeforeUnloadEvent) => event.preventDefault();
    window.addEventListener("beforeunload", warn);
    return () => window.removeEventListener("beforeunload", warn);
  }, [dirty]);

  /** A change from the AI: always its own undo step. */
  function applyAi(next: BrandSiteConfig) {
    setPast((steps) => [...steps.slice(-30), draft]);
    setDraft(next);
  }

  /** A change by hand: typing in a field is one undo step, not one per letter. */
  function applyManual(patch: Partial<BrandSiteConfig>) {
    const now = Date.now();
    if (now - lastManualEdit.current > 1500) setPast((steps) => [...steps.slice(-30), draft]);
    lastManualEdit.current = now;
    setDraft((current) => ({ ...current, ...patch }));
  }

  function undo() {
    const previous = past.at(-1);
    if (!previous) return;
    setPast((steps) => steps.slice(0, -1));
    setDraft(previous);
    lastManualEdit.current = 0;
  }

  async function publish() {
    try {
      await save.mutateAsync({ id: brand.id, site: draft });
      toast.success("Website published");
    } catch (error) {
      toast.error(error instanceof Error ? error.message : "Couldn't publish the website.");
    }
  }

  return (
    <div className="space-y-4">
      <div className="flex flex-wrap items-center justify-between gap-3">
        <p className="text-sm text-muted-foreground">
          {dirty ? (
            <span className="font-medium text-foreground">Unpublished changes</span>
          ) : (
            "Your website is up to date."
          )}{" "}
          {notLive > 0 && (
            <>
              {notLive === 1 ? "One collection isn't" : `${notLive} collections aren't`} live yet, so {notLive === 1 ? "it isn't" : "they aren't"} shown.
            </>
          )}
        </p>
        <div className="flex items-center gap-2">
          <Button variant="ghost" onClick={undo} disabled={past.length === 0}>
            <Undo2 /> Undo
          </Button>
          <Button
            variant="outline"
            disabled={!dirty || save.isPending}
            onClick={() => {
              setPast((steps) => [...steps.slice(-30), draft]);
              setDraft(brand.site);
            }}
          >
            Discard changes
          </Button>
          <Button onClick={() => void publish()} disabled={!dirty || save.isPending}>
            {save.isPending ? "Publishing…" : "Publish changes"}
          </Button>
        </div>
      </div>

      <div className="grid gap-5 lg:h-[calc(100dvh-17rem)] lg:min-h-[36rem] lg:grid-cols-[23rem_1fr]">
        <section aria-label="Edit the website" className="flex min-h-[32rem] flex-col overflow-hidden rounded-xl border bg-card lg:min-h-0">
          <div role="tablist" aria-label="How to edit" className="flex gap-1 border-b p-1.5">
            {(
              [
                ["chat", "Chat with AI"],
                ["edit", "Edit by hand"],
              ] as const
            ).map(([value, label]) => (
              <button
                key={value}
                type="button"
                role="tab"
                aria-selected={panel === value}
                onClick={() => setPanel(value)}
                className={cn(
                  "h-8 flex-1 rounded-md text-sm font-medium outline-none focus-visible:ring-3 focus-visible:ring-ring/50",
                  panel === value ? "bg-muted text-foreground" : "text-muted-foreground hover:text-foreground",
                )}
              >
                {label}
              </button>
            ))}
          </div>
          {/* Both stay mounted so the conversation survives switching panels. */}
          <div className={cn("min-h-0 flex-1", panel !== "chat" && "hidden")} role="tabpanel">
            <WebsiteChat brand={brand} draft={draft} collections={collections} onApply={applyAi} />
          </div>
          <div className={cn("min-h-0 flex-1 overflow-y-auto", panel !== "edit" && "hidden")} role="tabpanel">
            <WebsiteControls brand={brand} draft={draft} collections={collections} onChange={applyManual} />
          </div>
        </section>

        <section aria-label="Preview" className="flex min-h-[32rem] flex-col overflow-hidden rounded-xl border bg-muted/50 lg:min-h-0">
          <div className="flex items-center justify-between gap-3 border-b bg-card px-3 py-2">
            <div role="group" aria-label="Preview size" className="flex gap-1">
              <DeviceButton active={device === "desktop"} onClick={() => setDevice("desktop")} icon={Monitor} label="Desktop" />
              <DeviceButton active={device === "phone"} onClick={() => setDevice("phone")} icon={Smartphone} label="Phone" />
            </div>
            <a
              href={PUBLIC_ROUTES.brand(brand.slug)}
              target="_blank"
              rel="noreferrer"
              className="inline-flex items-center gap-1.5 rounded text-sm text-muted-foreground outline-none hover:text-foreground focus-visible:ring-3 focus-visible:ring-ring/50"
            >
              <ExternalLink className="size-3.5" aria-hidden /> Live page
            </a>
          </div>
          <div className="min-h-0 flex-1 overflow-y-auto p-3 sm:p-4">
            <div
              className={cn(
                "mx-auto overflow-hidden rounded-lg shadow-[0_0_0_1px_rgba(0,0,0,0.06),0_8px_24px_-12px_rgba(0,0,0,0.18)] transition-[max-width] duration-300 motion-reduce:transition-none",
                device === "phone" ? "max-w-[390px]" : "max-w-full",
              )}
            >
              <BrandSiteView site={site} config={draft} preview />
            </div>
          </div>
        </section>
      </div>
    </div>
  );
}

function DeviceButton({ active, onClick, icon: Icon, label }: { active: boolean; onClick: () => void; icon: typeof Monitor; label: string }) {
  return (
    <button
      type="button"
      aria-pressed={active}
      onClick={onClick}
      className={cn(
        "inline-flex h-7 items-center gap-1.5 rounded-md px-2.5 text-[0.8125rem] font-medium outline-none focus-visible:ring-3 focus-visible:ring-ring/50",
        active ? "bg-muted text-foreground" : "text-muted-foreground hover:text-foreground",
      )}
    >
      <Icon className="size-3.5" aria-hidden /> {label}
    </button>
  );
}
