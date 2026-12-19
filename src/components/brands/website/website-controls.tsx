"use client";

import { ArrowDown, ArrowUp } from "lucide-react";
import type { ReactNode } from "react";

import { Button } from "@/components/ui/button";
import { Input } from "@/components/ui/input";
import { Label } from "@/components/ui/label";
import { Switch } from "@/components/ui/switch";
import { Textarea } from "@/components/ui/textarea";
import { BRAND_SITE_LIMITS, safeEmail, safePhone, safeUrl, type BrandSiteConfig } from "@/lib/brand-site/schema";
import type { CatalogueTheme } from "@/lib/catalog/schema";
import type { ShareSnapshot } from "@/lib/catalog/snapshot";
import { cn } from "@/lib/utils";
import type { Brand } from "@/types/domain";

/** Every website setting as a plain control, for exact changes the chat would be slow for. */
export function WebsiteControls({
  brand,
  draft,
  collections,
  onChange,
}: {
  brand: Brand;
  draft: BrandSiteConfig;
  collections: ShareSnapshot[];
  onChange: (patch: Partial<BrandSiteConfig>) => void;
}) {
  const hidden = new Set(draft.hiddenCollections);
  const slugs = collections.map((c) => c.site.slug);

  function move(index: number, by: -1 | 1) {
    const next = [...slugs];
    [next[index], next[index + by]] = [next[index + by], next[index]];
    onChange({ collectionOrder: next });
  }

  function toggle(slug: string, shown: boolean) {
    const rest = draft.hiddenCollections.filter((s) => s !== slug);
    onChange({ hiddenCollections: shown ? rest : [...rest, slug] });
  }

  const setTheme = (patch: Partial<CatalogueTheme>) => onChange({ theme: { ...draft.theme, ...patch } });

  return (
    <div className="divide-y">
      <Group title="Top of the page">
        <Field id="site-heading" label="Heading">
          <Input id="site-heading" value={draft.heading} maxLength={BRAND_SITE_LIMITS.heading} placeholder={brand.name} onChange={(e) => onChange({ heading: e.target.value })} />
        </Field>
        <Field id="site-intro" label="Intro">
          <Textarea
            id="site-intro"
            value={draft.intro}
            maxLength={BRAND_SITE_LIMITS.intro}
            rows={3}
            placeholder={brand.description || "A sentence or two about what the brand makes."}
            onChange={(e) => onChange({ intro: e.target.value })}
          />
        </Field>
        <Choice
          label="Alignment"
          value={draft.heroAlign}
          options={[
            ["left", "Left"],
            ["center", "Centre"],
          ]}
          onChange={(heroAlign) => onChange({ heroAlign })}
        />
        <Field id="site-button-label" label="Button label (optional)">
          <Input
            id="site-button-label"
            value={draft.buttonLabel}
            maxLength={BRAND_SITE_LIMITS.buttonLabel}
            placeholder="e.g. Visit our shop"
            onChange={(e) => onChange({ buttonLabel: e.target.value })}
          />
        </Field>
        <Field id="site-button-url" label="Button link" problem={draft.buttonUrl && !safeUrl(draft.buttonUrl) ? "Enter a web address, like oakandco.com/shop" : undefined}>
          <Input
            id="site-button-url"
            value={draft.buttonUrl}
            maxLength={BRAND_SITE_LIMITS.url}
            placeholder="oakandco.com/shop"
            inputMode="url"
            onChange={(e) => onChange({ buttonUrl: e.target.value })}
          />
        </Field>
      </Group>

      <Group title="Collections" hint={collections.length === 0 ? "Live collections appear here once their links are created." : undefined}>
        <ul className="space-y-1.5">
          {collections.map((collection, index) => {
            const shown = !hidden.has(collection.site.slug);
            return (
              <li key={collection.site.slug} className="flex items-center gap-2 rounded-lg border bg-background py-1.5 pr-2 pl-3">
                <span className={cn("min-w-0 flex-1 truncate text-sm", !shown && "text-muted-foreground line-through")}>{collection.site.name}</span>
                <Button variant="ghost" size="icon-xs" disabled={index === 0} onClick={() => move(index, -1)} aria-label={`Move ${collection.site.name} up`}>
                  <ArrowUp />
                </Button>
                <Button
                  variant="ghost"
                  size="icon-xs"
                  disabled={index === collections.length - 1}
                  onClick={() => move(index, 1)}
                  aria-label={`Move ${collection.site.name} down`}
                >
                  <ArrowDown />
                </Button>
                <Switch size="sm" checked={shown} onCheckedChange={(checked) => toggle(collection.site.slug, checked)} aria-label={`Show ${collection.site.name}`} />
              </li>
            );
          })}
        </ul>
      </Group>

      <Group title="Look">
        <Choice
          label="Typeface"
          value={draft.font}
          options={[
            ["sans", "Modern"],
            ["serif", "Classic"],
          ]}
          onChange={(font) => onChange({ font })}
        />
        <Choice
          label="Products per row"
          value={String(draft.columns) as "2" | "3" | "4"}
          options={[
            ["2", "2"],
            ["3", "3"],
            ["4", "4"],
          ]}
          onChange={(columns) => onChange({ columns: Number(columns) as 2 | 3 | 4 })}
        />
        <Choice
          label="Picture shape"
          value={draft.imageShape}
          options={[
            ["square", "Square"],
            ["portrait", "Tall"],
            ["landscape", "Wide"],
          ]}
          onChange={(imageShape) => onChange({ imageShape })}
        />
        <Toggle id="site-prices" label="Show prices" checked={draft.showPrices} onChange={(showPrices) => onChange({ showPrices })} />
        <Toggle id="site-nav" label="Collection links at the top" checked={draft.showNav} onChange={(showNav) => onChange({ showNav })} />
        <div className="space-y-2">
          <p className="text-sm font-medium">Colours</p>
          <div className="grid grid-cols-1 gap-1.5">
            <Colour label="Background" value={draft.theme.background} onChange={(background) => setTheme({ background })} />
            <Colour label="Picture backdrop" value={draft.theme.surface} onChange={(surface) => setTheme({ surface })} />
            <Colour label="Text" value={draft.theme.text} onChange={(text) => setTheme({ text })} />
            <Colour label="Buttons" value={draft.theme.accent} onChange={(accent) => setTheme({ accent })} />
            <Colour label="Button text" value={draft.theme.accentText} onChange={(accentText) => setTheme({ accentText })} />
          </div>
        </div>
      </Group>

      <Group title="About section" hint="Shown near the end of the page when it has text.">
        <Field id="site-about-heading" label="Heading">
          <Input
            id="site-about-heading"
            value={draft.aboutHeading}
            maxLength={BRAND_SITE_LIMITS.aboutHeading}
            placeholder={`About ${brand.name}`}
            onChange={(e) => onChange({ aboutHeading: e.target.value })}
          />
        </Field>
        <Field id="site-about-text" label="Text">
          <Textarea id="site-about-text" value={draft.aboutText} maxLength={BRAND_SITE_LIMITS.aboutText} rows={5} onChange={(e) => onChange({ aboutText: e.target.value })} />
        </Field>
      </Group>

      <Group title="Contact" hint="Each detail is shown at the bottom of the page when filled in.">
        <Field id="site-email" label="Email" problem={draft.email && !safeEmail(draft.email) ? "Enter a full email address" : undefined}>
          <Input id="site-email" type="email" value={draft.email} maxLength={BRAND_SITE_LIMITS.email} onChange={(e) => onChange({ email: e.target.value })} />
        </Field>
        <Field id="site-phone" label="Phone" problem={draft.phone && !safePhone(draft.phone) ? "Use digits, spaces and + ( ) -" : undefined}>
          <Input id="site-phone" type="tel" value={draft.phone} maxLength={BRAND_SITE_LIMITS.phone} onChange={(e) => onChange({ phone: e.target.value })} />
        </Field>
        <Field id="site-address" label="Address or city">
          <Input id="site-address" value={draft.address} maxLength={BRAND_SITE_LIMITS.address} onChange={(e) => onChange({ address: e.target.value })} />
        </Field>
        <Field id="site-website" label="Brand's own website" problem={draft.website && !safeUrl(draft.website) ? "Enter a web address, like oakandco.com" : undefined}>
          <Input
            id="site-website"
            value={draft.website}
            maxLength={BRAND_SITE_LIMITS.url}
            placeholder="oakandco.com"
            inputMode="url"
            onChange={(e) => onChange({ website: e.target.value })}
          />
        </Field>
      </Group>
    </div>
  );
}

function Group({ title, hint, children }: { title: string; hint?: string; children: ReactNode }) {
  return (
    <section className="space-y-4 px-4 py-5">
      <div>
        <h2 className="text-[0.9375rem] font-semibold">{title}</h2>
        {hint && <p className="mt-1 text-[0.8125rem] text-muted-foreground">{hint}</p>}
      </div>
      {children}
    </section>
  );
}

function Field({ id, label, problem, children }: { id: string; label: string; problem?: string; children: ReactNode }) {
  return (
    <div className="space-y-1.5">
      <Label htmlFor={id} className="text-sm font-medium">
        {label}
      </Label>
      {children}
      {problem && <p className="text-[0.8125rem] text-destructive">{problem} — it won&rsquo;t be shown until it&rsquo;s fixed.</p>}
    </div>
  );
}

function Choice<T extends string>({
  label,
  value,
  options,
  onChange,
}: {
  label: string;
  value: T;
  options: readonly (readonly [T, string])[];
  onChange: (value: T) => void;
}) {
  return (
    <div className="space-y-1.5">
      <p className="text-sm font-medium">{label}</p>
      <div role="radiogroup" aria-label={label} className="flex gap-1 rounded-lg bg-muted p-1">
        {options.map(([option, text]) => (
          <button
            key={option}
            type="button"
            role="radio"
            aria-checked={value === option}
            onClick={() => onChange(option)}
            className={cn(
              "h-7 flex-1 rounded-md text-[0.8125rem] font-medium outline-none focus-visible:ring-3 focus-visible:ring-ring/50",
              value === option ? "bg-background text-foreground shadow-sm" : "text-muted-foreground hover:text-foreground",
            )}
          >
            {text}
          </button>
        ))}
      </div>
    </div>
  );
}

function Toggle({ id, label, checked, onChange }: { id: string; label: string; checked: boolean; onChange: (checked: boolean) => void }) {
  return (
    <div className="flex items-center justify-between gap-3">
      <Label htmlFor={id} className="text-sm font-medium">
        {label}
      </Label>
      <Switch id={id} checked={checked} onCheckedChange={onChange} />
    </div>
  );
}

function Colour({ label, value, onChange }: { label: string; value: string; onChange: (value: string) => void }) {
  return (
    <label className="flex items-center gap-3 rounded-lg border bg-background py-1.5 pr-3 pl-1.5 text-sm">
      <input
        type="color"
        value={value}
        onChange={(e) => onChange(e.target.value)}
        className="size-7 shrink-0 cursor-pointer rounded-md border-0 bg-transparent p-0"
        aria-label={label}
      />
      <span className="flex-1">{label}</span>
      <span className="font-mono text-xs text-muted-foreground uppercase">{value}</span>
    </label>
  );
}
