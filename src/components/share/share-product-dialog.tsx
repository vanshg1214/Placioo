"use client";

import { Download, ExternalLink, Link2, Box, ScanLine, Video } from "lucide-react";
import QRCode from "qrcode";
import { useEffect, useMemo, useState } from "react";

import { Button } from "@/components/ui/button";
import { Dialog, DialogContent, DialogDescription, DialogHeader, DialogTitle } from "@/components/ui/dialog";
import { Input } from "@/components/ui/input";
import { Label } from "@/components/ui/label";
import { Switch } from "@/components/ui/switch";
import type { SharedProduct } from "@/lib/catalog/snapshot";
import { PUBLIC_ROUTES } from "@/lib/constants";
import {
  arButtonSnippet,
  arLinkSnippet,
  DEFAULT_MODEL_EMBED,
  embedModelUrl,
  MODEL_HEIGHT,
  modelIframeSnippet,
  type ArButtonOptions,
  type ButtonShape,
  type ModelEmbedOptions,
} from "@/lib/share/snippets";
import { cn } from "@/lib/utils";
import { ColorField } from "./controls";
import { CopyCode, CopyLink } from "./copy-field";
import { qrTargetUrl } from "@/lib/share/qr-target";
import { TurntableTab } from "./turntable-tab";

/* eslint-disable @next/next/no-img-element -- generated data: URLs need no optimisation */

type Tab = "link" | "model" | "button" | "video";

const TABS: ReadonlyArray<{ id: Tab; label: string; icon: typeof Link2 }> = [
  { id: "link", label: "Link & QR code", icon: Link2 },
  { id: "model", label: "3D viewer embed", icon: Box },
  { id: "button", label: "AR button embed", icon: ScanLine },
  { id: "video", label: "Turntable video", icon: Video },
];

const SHAPES: ReadonlyArray<{ id: ButtonShape; label: string }> = [
  { id: "pill", label: "Pill" },
  { id: "rounded", label: "Rounded" },
  { id: "square", label: "Square" },
];

const isLocalHost = (origin: string) => {
  const host = new URL(origin).hostname;
  return ["localhost", "127.0.0.1", "[::1]"].includes(host) || host.endsWith(".localhost");
};

/**
 * Everything needed to put one product in front of customers: its link and QR
 * code, a 3D viewer for any website, and an AR button for any website.
 */
export function ShareProductDialog({
  open,
  onOpenChange,
  site,
  product,
  arLabel,
  localMode,
}: {
  open: boolean;
  onOpenChange: (open: boolean) => void;
  site: string;
  product: SharedProduct;
  arLabel: string;
  localMode: boolean;
}) {
  const [tab, setTab] = useState<Tab>("link");
  const origin = typeof window === "undefined" ? "" : window.location.origin;

  return (
    <Dialog open={open} onOpenChange={onOpenChange}>
      <DialogContent className="max-h-[calc(100dvh-2rem)] grid-cols-[minmax(0,1fr)] gap-0 overflow-y-auto p-0 sm:max-w-[56rem]">
        <DialogHeader className="border-b px-6 pt-5 pb-4">
          <DialogTitle className="text-lg">Share {product.name}</DialogTitle>
          <DialogDescription>
            Send the link, print the QR code, add the 3D viewer and AR button to your own website, or make a video.
          </DialogDescription>
          <div role="tablist" aria-label="How to share" className="mt-3 flex flex-wrap gap-1">
            {TABS.map(({ id, label, icon: Icon }) => (
              <button
                key={id}
                role="tab"
                type="button"
                aria-selected={tab === id}
                onClick={() => setTab(id)}
                className={cn(
                  "inline-flex h-9 items-center gap-2 rounded-lg px-3 text-sm font-medium outline-none transition-colors focus-visible:ring-3 focus-visible:ring-ring/50",
                  tab === id ? "bg-foreground text-background" : "text-muted-foreground hover:bg-muted hover:text-foreground",
                )}
              >
                <Icon className="size-4" aria-hidden />
                {label}
              </button>
            ))}
          </div>
        </DialogHeader>

        <div className="space-y-5 px-6 py-5">
          {(localMode || (origin && isLocalHost(origin))) && <DevNotice localMode={localMode} />}
          {tab === "link" && <LinkTab origin={origin} site={site} product={product} />}
          {tab === "model" && <ModelTab origin={origin} site={site} product={product} />}
          {tab === "button" && <ButtonTab origin={origin} site={site} product={product} arLabel={arLabel} />}
          {tab === "video" && <TurntableTab product={product} />}
        </div>
      </DialogContent>
    </Dialog>
  );
}

function DevNotice({ localMode }: { localMode: boolean }) {
  return (
    <p className="rounded-xl border border-warning/30 bg-warning-soft p-3.5 text-[0.8125rem] leading-relaxed">
      <strong className="font-semibold">Test addresses.</strong>{" "}
      {localMode
        ? "In local development mode, links and embeds only open in this browser on this computer. Once the app runs on its real address, the same codes work anywhere."
        : "These codes point at this computer (localhost), so phones and other websites can't reach them yet. Copy them again from the deployed app."}
    </p>
  );
}

/* ---------------------------------------------------------------- Link & QR */

function LinkTab({ origin, site, product }: { origin: string; site: string; product: SharedProduct }) {
  const url = `${origin}${PUBLIC_ROUTES.product(site, product.slug)}`;
  const qrTarget = qrTargetUrl(url);
  const [preview, setPreview] = useState<string | null>(null);

  useEffect(() => {
    let cancelled = false;
    QRCode.toDataURL(qrTarget, { margin: 2, width: 360, color: { dark: "#0a0a0b", light: "#ffffff" } })
      .then((data) => !cancelled && setPreview(data))
      .catch(() => undefined);
    return () => {
      cancelled = true;
    };
  }, [qrTarget]);

  async function download(kind: "png" | "svg") {
    const name = `${product.slug}-qr.${kind}`;
    const href =
      kind === "png"
        ? await QRCode.toDataURL(qrTarget, { margin: 4, width: 1200, color: { dark: "#000000", light: "#ffffff" } })
        : URL.createObjectURL(new Blob([await QRCode.toString(qrTarget, { type: "svg", margin: 4 })], { type: "image/svg+xml" }));
    const link = document.createElement("a");
    link.href = href;
    link.download = name;
    link.click();
    if (kind === "svg") setTimeout(() => URL.revokeObjectURL(href), 1000);
  }

  return (
    <div className="grid gap-6 md:grid-cols-[1fr_15rem]">
      <div className="space-y-5">
        <div>
          <Label className="mb-2 block">Product link</Label>
          <CopyLink value={url} />
          <p className="mt-2 text-[0.8125rem] leading-relaxed text-muted-foreground">
            Opens the product in 3D with a button that starts AR. Use it in messages, emails, social posts and ads.
          </p>
        </div>
        <div>
          <Label className="mb-2 block">Address, for online stores</Label>
          <CopyLink value={`${site}/${product.slug}`} />
          <p className="mt-2 text-[0.8125rem] leading-relaxed text-muted-foreground">
            What the store fills in on this product once its product pages are set up (Online store setup, on the brand&apos;s Share tab).
          </p>
        </div>
        <Button variant="outline" nativeButton={false} render={<a href={url} target="_blank" rel="noreferrer" />}>
          <ExternalLink /> Open the product page
        </Button>
      </div>

      <div className="rounded-xl border bg-muted/30 p-4 text-center">
        <div className="mx-auto aspect-square w-40 rounded-lg bg-white p-1">
          {preview && <img src={preview} alt={`QR code for ${product.name}`} className="size-full" />}
        </div>
        <p className="mt-3 text-[0.8125rem] leading-relaxed text-muted-foreground">
          Scanning opens the product ready for AR. Print it on packaging, labels or in-store signs.
        </p>
        <div className="mt-3 flex justify-center gap-2">
          <Button size="sm" variant="outline" onClick={() => download("png")}>
            <Download /> PNG
          </Button>
          <Button size="sm" variant="outline" onClick={() => download("svg")}>
            <Download /> SVG
          </Button>
        </div>
      </div>
    </div>
  );
}

/* ---------------------------------------------------------------- 3D viewer */

function ModelTab({ origin, site, product }: { origin: string; site: string; product: SharedProduct }) {
  const [options, setOptions] = useState<ModelEmbedOptions>(DEFAULT_MODEL_EMBED);
  const [heightText, setHeightText] = useState(String(DEFAULT_MODEL_EMBED.height));
  const code = modelIframeSnippet(origin, site, product.slug, product.name, options);
  const previewUrl = embedModelUrl(origin, site, product.slug, options);
  const set = (patch: Partial<ModelEmbedOptions>) => setOptions((current) => ({ ...current, ...patch }));

  return (
    <div className="space-y-5">
      <div className="grid gap-6 md:grid-cols-[15rem_1fr]">
        <div className="space-y-4">
          <div>
            <Label htmlFor="embed-height" className="mb-2 block">
              Height (pixels)
            </Label>
            <Input
              id="embed-height"
              inputMode="numeric"
              value={heightText}
              onChange={(event) => {
                setHeightText(event.target.value);
                const value = Number(event.target.value);
                if (value >= MODEL_HEIGHT.min && value <= MODEL_HEIGHT.max) set({ height: Math.round(value) });
              }}
              onBlur={() => setHeightText(String(options.height))}
            />
            <p className="mt-1.5 text-xs text-muted-foreground">The width fills the space it&apos;s placed in.</p>
          </div>
          <ToggleRow label="AR button" hint="Shown on the viewer" checked={options.ar} onChange={(ar) => set({ ar })} disabled={!product.ar} />
          <ToggleRow label="Turn slowly" hint="Until a visitor touches it" checked={options.rotate} onChange={(rotate) => set({ rotate })} />
          <ToggleRow
            label="See-through background"
            hint="Your page shows behind the product"
            checked={options.transparent}
            onChange={(transparent) => set({ transparent })}
          />
        </div>

        <div>
          <p className="mb-2 text-sm font-medium">Preview</p>
          <div className="overflow-hidden rounded-xl border bg-[repeating-conic-gradient(#f4f4f5_0_25%,#fff_0_50%)] bg-[size:20px_20px]">
            <iframe
              key={previewUrl}
              src={previewUrl}
              title={`${product.name} 3D viewer preview`}
              className="block w-full border-0"
              style={{ height: Math.min(options.height, 340) }}
            />
          </div>
        </div>
      </div>

      <CopyCode code={code} label="Paste into your website's HTML" />
      <p className="text-[0.8125rem] leading-relaxed text-muted-foreground">
        For one page, paste it in a “Custom HTML” or “Embed code” block. For a whole online store, use Online store setup on the brand&apos;s Share tab instead.
      </p>
    </div>
  );
}

/* ---------------------------------------------------------------- AR button */

function ButtonTab({ origin, site, product, arLabel }: { origin: string; site: string; product: SharedProduct; arLabel: string }) {
  const [options, setOptions] = useState<ArButtonOptions>({ label: arLabel, color: "#18181b", textColor: "#ffffff", shape: "pill" });
  const [showLink, setShowLink] = useState(false);
  const set = (patch: Partial<ArButtonOptions>) => setOptions((current) => ({ ...current, ...patch }));
  const code = arButtonSnippet(origin, site, product.slug, options);

  // The preview runs the real embed script, exactly as a customer's website would.
  const previewDoc = useMemo(
    () =>
      `<!doctype html><html><head><meta name="viewport" content="width=device-width"><style>` +
      `html,body{height:100%;margin:0}body{display:flex;align-items:center;justify-content:center;background:#fff}</style>` +
      `</head><body>${code}</body></html>`,
    [code],
  );

  if (!product.ar) {
    return (
      <p className="rounded-xl border bg-muted/40 p-4 text-sm leading-relaxed">
        AR is turned off for this product. Turn on “Offer AR” on the product, then update the links to get an AR button.
      </p>
    );
  }

  return (
    <div className="space-y-5">
      <div className="grid gap-6 md:grid-cols-[15rem_1fr]">
        <div className="space-y-4">
          <div>
            <Label htmlFor="ar-label" className="mb-2 block">
              Button text
            </Label>
            <Input id="ar-label" value={options.label} maxLength={40} onChange={(event) => set({ label: event.target.value })} />
          </div>
          <div className="grid grid-cols-2 gap-3">
            <ColorField label="Button" value={options.color} onChange={(color) => set({ color })} />
            <ColorField label="Text" value={options.textColor} onChange={(textColor) => set({ textColor })} />
          </div>
          <div>
            <p className="mb-2 text-sm font-medium">Corners</p>
            <div className="flex gap-1 rounded-lg bg-muted p-1">
              {SHAPES.map((shape) => (
                <button
                  key={shape.id}
                  type="button"
                  aria-pressed={options.shape === shape.id}
                  onClick={() => set({ shape: shape.id })}
                  className={cn(
                    "h-7 flex-1 rounded-md text-xs font-medium outline-none focus-visible:ring-3 focus-visible:ring-ring/50",
                    options.shape === shape.id ? "bg-background shadow-sm" : "text-muted-foreground hover:text-foreground",
                  )}
                >
                  {shape.label}
                </button>
              ))}
            </div>
          </div>
        </div>

        <div>
          <p className="mb-2 text-sm font-medium">Preview</p>
          <iframe srcDoc={previewDoc} title="AR button preview" className="block h-44 w-full rounded-xl border bg-white" />
          <p className="mt-2 text-[0.8125rem] leading-relaxed text-muted-foreground">
            Phones open AR straight away. On a computer it shows a QR code to scan with a phone.
          </p>
        </div>
      </div>

      <CopyCode code={code} label="Paste where the button should appear" />
      <p className="text-[0.8125rem] leading-relaxed text-muted-foreground">
        Several buttons on one page need the script line only once.{" "}
        <button type="button" className="font-medium text-foreground underline underline-offset-4" onClick={() => setShowLink((v) => !v)}>
          {showLink ? "Hide" : "Website doesn't allow scripts?"}
        </button>
      </p>
      {showLink && (
        <div className="space-y-2">
          <CopyCode code={arLinkSnippet(origin, site, product.slug, options)} label="Plain link version" />
          <p className="text-[0.8125rem] leading-relaxed text-muted-foreground">
            This opens the product page in a new tab first, where one more tap starts AR.
          </p>
        </div>
      )}
    </div>
  );
}

function ToggleRow({
  label,
  hint,
  checked,
  onChange,
  disabled,
}: {
  label: string;
  hint: string;
  checked: boolean;
  onChange: (value: boolean) => void;
  disabled?: boolean;
}) {
  return (
    <label className={cn("flex items-center justify-between gap-3", disabled && "opacity-50")}>
      <span>
        <span className="block text-sm font-medium">{label}</span>
        <span className="block text-xs text-muted-foreground">{hint}</span>
      </span>
      <Switch checked={checked && !disabled} onCheckedChange={onChange} disabled={disabled} />
    </label>
  );
}
