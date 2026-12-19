"use client";

import { ArrowDown, ArrowUp, Download, ExternalLink, LayoutGrid, Loader2, Sparkles } from "lucide-react";
import { useEffect, useLayoutEffect, useMemo, useRef, useState } from "react";
import { toast } from "sonner";

import { CatalogueView } from "@/components/share/public/catalogue-page";
import { Button } from "@/components/ui/button";
import { Input } from "@/components/ui/input";
import { Label } from "@/components/ui/label";
import { Switch } from "@/components/ui/switch";
import { Textarea } from "@/components/ui/textarea";
import { useSaveShareConfig } from "@/hooks/use-catalog";
import { useCategories } from "@/hooks/use-products";
import {
  AI_CATALOGUE_ENDPOINT,
  AI_CATALOGUE_MAX_PRODUCTS,
  type AiCatalogueRequest,
  type AiCatalogueResponse,
} from "@/lib/ai/catalogue";
import { CATALOGUE_LIMITS, type CatalogConfig, type CatalogueSettings } from "@/lib/catalog/schema";
import { orderCatalogue, type ShareSnapshot } from "@/lib/catalog/snapshot";
import { PUBLIC_ROUTES } from "@/lib/constants";
import { buildCatalogueHtml, catalogueFileName } from "@/lib/share/catalogue-html";
import { cn } from "@/lib/utils";
import type { Product } from "@/types/domain";
import { ColorField, Segmented } from "./controls";
import { CopyLink } from "./copy-field";

const LAYOUTS = [
  { value: "grid", label: "Grid" },
  { value: "list", label: "List" },
  { value: "showcase", label: "Showcase" },
] as const;
const COLUMNS = [
  { value: 2, label: "2" },
  { value: 3, label: "3" },
  { value: 4, label: "4" },
] as const;
const FONTS = [
  { value: "sans", label: "Modern" },
  { value: "serif", label: "Classic" },
] as const;

const EXAMPLES = [
  "A clean, minimal page with prices, newest products first",
  "Warm and premium: serif type, soft beige colours, one large product per row",
  "A dark page for our lighting range, three per row, no prices",
];

/**
 * The optional catalogue page: off until the owner asks for it. The AI drafts
 * it from a description; every setting stays editable, with a live preview.
 * It goes public with the next "Update links", like everything else.
 */
export function CatalogueSection({
  projectId,
  projectName,
  config,
  live,
  products,
}: {
  projectId: string;
  projectName: string;
  config: CatalogConfig;
  /** What's live now: the preview uses these products (only published products have public 3D files). */
  live: ShareSnapshot;
  products: Product[];
}) {
  const save = useSaveShareConfig(projectId);
  const [draft, setDraft] = useState<CatalogueSettings>(config.catalogue);
  const [arLabel, setArLabel] = useState(config.arLabel);
  const [prompt, setPrompt] = useState("");
  const [drafting, setDrafting] = useState(false);
  const [summary, setSummary] = useState<string | null>(null);
  const categories = useCategories(projectId);

  // Save shortly after the owner stops changing things, on top of the latest saved settings.
  const latest = useRef(config);
  useEffect(() => {
    latest.current = config;
  }, [config]);
  const timer = useRef<ReturnType<typeof setTimeout> | null>(null);
  useEffect(() => () => {
    if (timer.current) clearTimeout(timer.current);
  }, []);
  function persist(nextDraft: CatalogueSettings, nextLabel: string) {
    if (timer.current) clearTimeout(timer.current);
    timer.current = setTimeout(() => {
      save.mutate(
        { ...latest.current, catalogue: nextDraft, arLabel: nextLabel.trim() || "View in your room" },
        { onError: () => toast.error("Couldn't save the catalogue. Check your connection and try again.") },
      );
    }, 600);
  }
  function update(next: CatalogueSettings) {
    setDraft(next);
    persist(next, arLabel);
  }
  function updateLabel(next: string) {
    setArLabel(next);
    persist(draft, next);
  }

  const set = (patch: Partial<CatalogueSettings>) => update({ ...draft, ...patch });
  const liveIds = live.products.map((p) => p.id);
  const orderedIds = orderCatalogue(liveIds, draft.productOrder);
  const byId = new Map(live.products.map((p) => [p.id, p]));
  const pending = products.filter((p) => p.status === "active" && p.model && !config.hiddenProducts.includes(p.id) && !byId.has(p.id)).length;

  const previewSnapshot = useMemo<ShareSnapshot>(() => {
    const { enabled: _enabled, productOrder: _order, ...settings } = draft;
    void _enabled;
    void _order;
    return { ...live, site: { ...live.site, arLabel: arLabel.trim() || "View in your room" }, catalogue: { ...settings, productIds: orderedIds } };
  }, [draft, live, arLabel, orderedIds]);

  async function aiDraft(request: string) {
    if (request.trim().length < 3) return toast.error("Describe the page you want.");
    const categoryName = new Map((categories.data ?? []).map((c) => [c.id, c.name]));
    const productById = new Map(products.map((p) => [p.id, p]));
    const listed = orderedIds.slice(0, AI_CATALOGUE_MAX_PRODUCTS);
    const body: AiCatalogueRequest = {
      projectId,
      prompt: request.trim(),
      projectName,
      products: listed.map((id) => {
        const shared = byId.get(id)!;
        const categoryId = productById.get(id)?.categoryId ?? null;
        return {
          name: shared.name.slice(0, 200),
          description: shared.description.slice(0, 600),
          price: shared.price,
          currency: shared.currency,
          category: categoryId ? (categoryName.get(categoryId) ?? null) : null,
        };
      }),
      current: {
        heading: draft.heading,
        intro: draft.intro,
        layout: draft.layout,
        columns: draft.columns,
        font: draft.font,
        showPrice: draft.showPrice,
        theme: draft.theme,
        order: listed.map((_, i) => i + 1),
      },
    };

    setDrafting(true);
    try {
      const response = await fetch(AI_CATALOGUE_ENDPOINT, { method: "POST", headers: { "Content-Type": "application/json" }, body: JSON.stringify(body) });
      const json = (await response.json().catch(() => null)) as (AiCatalogueResponse & { error?: { message: string } }) | null;
      if (!response.ok || !json || json.error) throw new Error(json?.error?.message ?? "The AI request failed. Please try again.");
      const { order, ...settings } = json.draft;
      update({ ...draft, ...settings, enabled: true, productOrder: order.map((n) => listed[n - 1]).filter(Boolean) });
      setSummary(json.summary);
      setPrompt("");
    } catch (error) {
      toast.error(error instanceof Error ? error.message : "The AI request failed.");
    } finally {
      setDrafting(false);
    }
  }

  const liveCatalogue = live.catalogue !== null;

  /* ---------------------------------------------------------------- off: invitation */
  if (!draft.enabled) {
    return (
      <section className="rounded-xl border bg-card p-5 sm:p-6">
        <div className="flex items-start gap-3">
          <span className="flex size-9 shrink-0 items-center justify-center rounded-lg bg-muted">
            <LayoutGrid className="size-[1.125rem]" aria-hidden />
          </span>
          <div className="min-w-0 flex-1">
            <h2 className="font-semibold">Catalogue page (optional)</h2>
            <p className="mt-1 max-w-2xl text-sm leading-relaxed text-muted-foreground">
              One page with all your shared products: each in 3D with its name, price, description and AR button. Describe the
              page you want and the AI drafts it. You can change everything after.
            </p>
            {liveCatalogue && <p className="mt-2 text-sm text-foreground">The catalogue is still live until you update the links.</p>}

            <form
              className="mt-4 max-w-2xl space-y-3"
              onSubmit={(event) => {
                event.preventDefault();
                void aiDraft(prompt);
              }}
            >
              <Textarea
                value={prompt}
                onChange={(event) => setPrompt(event.target.value)}
                maxLength={1500}
                rows={3}
                placeholder="e.g. A calm, premium page for our bathroom range. Light neutral colours, show prices, taps first."
                aria-label="Describe your catalogue page"
              />
              <div className="flex flex-wrap gap-2">
                {EXAMPLES.map((example) => (
                  <button
                    key={example}
                    type="button"
                    onClick={() => setPrompt(example)}
                    className="rounded-full border px-3 py-1 text-xs text-muted-foreground transition-colors hover:bg-muted hover:text-foreground"
                  >
                    {example}
                  </button>
                ))}
              </div>
              <div className="flex flex-wrap items-center gap-3 pt-1">
                <Button type="submit" disabled={drafting}>
                  {drafting ? <Loader2 className="animate-spin" /> : <Sparkles />}
                  {drafting ? "Drafting your page…" : "Draft with AI"}
                </Button>
                <Button type="button" variant="ghost" onClick={() => set({ enabled: true, heading: draft.heading || projectName })} disabled={drafting}>
                  Start from a blank page
                </Button>
              </div>
            </form>
          </div>
        </div>
      </section>
    );
  }

  /* ---------------------------------------------------------------- on: editor + preview */
  const origin = typeof window === "undefined" ? "" : window.location.origin;
  const pageUrl = `${origin}${PUBLIC_ROUTES.collection(live.site.brand.slug, live.site.slug)}`;

  function download() {
    if (!live.catalogue) return;
    const html = buildCatalogueHtml(live, origin);
    const url = URL.createObjectURL(new Blob([html], { type: "text/html" }));
    const link = document.createElement("a");
    link.href = url;
    link.download = catalogueFileName(live);
    link.click();
    setTimeout(() => URL.revokeObjectURL(url), 1000);
  }

  return (
    <section className="overflow-hidden rounded-xl border bg-card">
      <div className="flex flex-wrap items-center justify-between gap-3 border-b px-5 py-3.5">
        <div className="flex items-center gap-2">
          <h2 className="font-semibold">Catalogue page</h2>
          <span className="text-[0.8125rem] text-muted-foreground">
            {save.isPending ? "Saving…" : liveCatalogue ? "· changes go live when you update the links" : "· goes live when you update the links"}
          </span>
        </div>
        <label className="flex items-center gap-2 text-sm">
          On
          <Switch checked onCheckedChange={() => set({ enabled: false })} aria-label="Turn off the catalogue page" />
        </label>
      </div>

      {liveCatalogue && (
        <div className="flex flex-col gap-3 border-b bg-muted/30 px-5 py-3.5 lg:flex-row lg:items-center">
          <CopyLink value={pageUrl} className="flex-1" />
          <div className="flex shrink-0 gap-2">
            <Button variant="outline" nativeButton={false} render={<a href={pageUrl} target="_blank" rel="noreferrer" />}>
              <ExternalLink /> Open
            </Button>
            <Button variant="outline" onClick={download} title="Your own copy of the live page, to host on your website">
              <Download /> Download HTML
            </Button>
          </div>
        </div>
      )}

      <form
        className="flex flex-col gap-2 border-b px-5 py-3.5 sm:flex-row"
        onSubmit={(event) => {
          event.preventDefault();
          void aiDraft(prompt);
        }}
      >
        <div className="relative flex-1">
          <Sparkles className="pointer-events-none absolute top-1/2 left-3 size-4 -translate-y-1/2 text-muted-foreground" aria-hidden />
          <Input
            value={prompt}
            onChange={(event) => setPrompt(event.target.value)}
            maxLength={1500}
            placeholder="Ask the AI to change it, e.g. “darker, with a serif heading” or “put the cheapest first”"
            className="pl-9"
            aria-label="Ask the AI to change the catalogue"
          />
        </div>
        <Button type="submit" disabled={drafting || prompt.trim().length < 3}>
          {drafting ? <Loader2 className="animate-spin" /> : <Sparkles />}
          {drafting ? "Working…" : "Apply"}
        </Button>
      </form>
      {summary && (
        <p className="border-b bg-brand-soft px-5 py-2.5 text-[0.8125rem]" role="status">
          {summary}
        </p>
      )}

      <div className="grid lg:grid-cols-[22rem_minmax(0,1fr)]">
        <div className={cn("space-y-5 border-b p-5 lg:border-r lg:border-b-0", drafting && "pointer-events-none opacity-60")}>
          <div>
            <Label htmlFor="cat-heading" className="mb-2 block">
              Heading
            </Label>
            <Input id="cat-heading" value={draft.heading} maxLength={CATALOGUE_LIMITS.heading} onChange={(e) => set({ heading: e.target.value })} />
          </div>
          <div>
            <Label htmlFor="cat-intro" className="mb-2 block">
              Introduction
            </Label>
            <Textarea id="cat-intro" rows={3} value={draft.intro} maxLength={CATALOGUE_LIMITS.intro} onChange={(e) => set({ intro: e.target.value })} />
          </div>

          <Segmented label="Layout" value={draft.layout} options={LAYOUTS} onChange={(layout) => set({ layout })} />
          {draft.layout === "grid" && <Segmented label="Products per row (wide screens)" value={draft.columns} options={COLUMNS} onChange={(columns) => set({ columns })} />}
          <Segmented label="Typeface" value={draft.font} options={FONTS} onChange={(font) => set({ font })} />

          <label className="flex items-center justify-between gap-3">
            <span className="text-sm font-medium">Show prices</span>
            <Switch checked={draft.showPrice} onCheckedChange={(showPrice) => set({ showPrice })} />
          </label>

          <div>
            <p className="mb-2 text-sm font-medium">Colours</p>
            <div className="grid grid-cols-2 gap-3">
              <ColorField label="Page" value={draft.theme.background} onChange={(background) => set({ theme: { ...draft.theme, background } })} />
              <ColorField label="Panels" value={draft.theme.surface} onChange={(surface) => set({ theme: { ...draft.theme, surface } })} />
              <ColorField label="Text" value={draft.theme.text} onChange={(text) => set({ theme: { ...draft.theme, text } })} />
              <ColorField label="AR button" value={draft.theme.accent} onChange={(accent) => set({ theme: { ...draft.theme, accent } })} />
              <ColorField label="Button text" value={draft.theme.accentText} onChange={(accentText) => set({ theme: { ...draft.theme, accentText } })} />
            </div>
          </div>

          <div>
            <Label htmlFor="cat-ar-label" className="mb-2 block">
              AR button text
            </Label>
            <Input id="cat-ar-label" value={arLabel} maxLength={CATALOGUE_LIMITS.arLabel} onChange={(e) => updateLabel(e.target.value)} />
            <p className="mt-1.5 text-xs text-muted-foreground">Used on product pages and embeds too.</p>
          </div>

          <div>
            <p className="mb-2 text-sm font-medium">Product order</p>
            <ol className="divide-y rounded-lg border">
              {orderedIds.map((id, index) => (
                <li key={id} className="flex items-center gap-2 py-1.5 pr-1.5 pl-3 text-sm">
                  <span className="w-5 text-xs text-muted-foreground tabular-nums">{index + 1}</span>
                  <span className="min-w-0 flex-1 truncate">{byId.get(id)?.name}</span>
                  <Button
                    type="button"
                    size="icon-xs"
                    variant="ghost"
                    aria-label={`Move ${byId.get(id)?.name} up`}
                    disabled={index === 0}
                    onClick={() => set({ productOrder: move(orderedIds, index, -1) })}
                  >
                    <ArrowUp />
                  </Button>
                  <Button
                    type="button"
                    size="icon-xs"
                    variant="ghost"
                    aria-label={`Move ${byId.get(id)?.name} down`}
                    disabled={index === orderedIds.length - 1}
                    onClick={() => set({ productOrder: move(orderedIds, index, 1) })}
                  >
                    <ArrowDown />
                  </Button>
                </li>
              ))}
            </ol>
            {pending > 0 && (
              <p className="mt-2 text-xs text-muted-foreground">
                {pending === 1 ? "1 more product appears" : `${pending} more products appear`} after you update the links.
              </p>
            )}
          </div>
        </div>

        <div className="min-w-0 bg-muted/40 p-4 sm:p-5">
          <p className="mb-3 text-sm font-medium">Preview</p>
          <ScaledPreview>
            <CatalogueView snapshot={previewSnapshot} preview />
          </ScaledPreview>
        </div>
      </div>
    </section>
  );
}

function move(ids: string[], index: number, by: -1 | 1): string[] {
  const next = [...ids];
  [next[index], next[index + by]] = [next[index + by], next[index]];
  return next;
}

const PREVIEW_WIDTH = 1280;

/** Shows the page as it looks on a laptop screen, scaled down to fit. */
function ScaledPreview({ children }: { children: React.ReactNode }) {
  const outer = useRef<HTMLDivElement>(null);
  const inner = useRef<HTMLDivElement>(null);
  const [scale, setScale] = useState(0.5);
  const [height, setHeight] = useState(600);

  useLayoutEffect(() => {
    const o = outer.current;
    const i = inner.current;
    if (!o || !i) return;
    const update = () => {
      const next = o.clientWidth / PREVIEW_WIDTH;
      setScale(next);
      setHeight(i.scrollHeight * next);
    };
    update();
    const observer = new ResizeObserver(update);
    observer.observe(o);
    observer.observe(i);
    return () => observer.disconnect();
  }, []);

  return (
    <div ref={outer} className="max-h-[44rem] overflow-y-auto rounded-lg border bg-white shadow-sm">
      <div style={{ height }} className="relative overflow-hidden">
        <div ref={inner} style={{ width: PREVIEW_WIDTH, transform: `scale(${scale})`, transformOrigin: "top left" }} className="absolute top-0 left-0">
          {children}
        </div>
      </div>
    </div>
  );
}
