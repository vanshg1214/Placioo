"use client";

import { Armchair, Frame, Maximize2, Ruler, Smartphone, type LucideIcon } from "lucide-react";
import { toast } from "sonner";

import { Card, PanelSection, ToggleRow } from "@/components/editor/controls";
import { useSaveArConfig } from "@/hooks/use-ar";
import { useUpdateProduct } from "@/hooks/use-products";
import { getErrorMessage } from "@/lib/errors";
import type { ArConfig, ArPlacement, ArScaleMode } from "@/lib/ar/schema";
import { cn } from "@/lib/utils";
import type { Product } from "@/types/domain";

interface ChoiceOption<T extends string> {
  value: T;
  title: string;
  description: string;
  icon: LucideIcon;
}

/** Big, self-explanatory radio cards for choices that need a sentence of context. */
function ChoiceCards<T extends string>({
  label,
  options,
  value,
  onChange,
}: {
  label: string;
  options: ReadonlyArray<ChoiceOption<T>>;
  value: T;
  onChange: (value: T) => void;
}) {
  return (
    <div role="radiogroup" aria-label={label} className="grid gap-2.5 sm:grid-cols-2">
      {options.map(({ value: optionValue, title, description, icon: Icon }) => {
        const selected = optionValue === value;
        return (
          <button
            key={optionValue}
            type="button"
            role="radio"
            aria-checked={selected}
            onClick={() => onChange(optionValue)}
            className={cn(
              "flex gap-3 rounded-2xl border p-4 text-left outline-none transition-colors focus-visible:ring-3 focus-visible:ring-ring/50",
              selected ? "border-primary bg-accent/70 ring-2 ring-primary/20" : "hover:border-foreground/25 hover:bg-muted/40",
            )}
          >
            <span className={cn("mt-0.5 flex size-9 shrink-0 items-center justify-center rounded-xl", selected ? "bg-primary text-primary-foreground" : "bg-secondary text-muted-foreground")}>
              <Icon className="size-[1.125rem]" aria-hidden />
            </span>
            <span>
              <span className="block text-sm font-semibold">{title}</span>
              <span className="mt-0.5 block text-xs leading-relaxed text-muted-foreground">{description}</span>
            </span>
          </button>
        );
      })}
    </div>
  );
}

const SCALE_OPTIONS: ReadonlyArray<ChoiceOption<ArScaleMode>> = [
  { value: "fixed", title: "True size", description: "Shown at real size, no resizing. Best for furniture and anything where size matters.", icon: Ruler },
  { value: "auto", title: "Resizable", description: "Customers can pinch to make it bigger or smaller. Good for decor and toys.", icon: Maximize2 },
];

const PLACEMENT_OPTIONS: ReadonlyArray<ChoiceOption<ArPlacement>> = [
  { value: "floor", title: "Floor or table", description: "Sits on a flat surface, like a chair, lamp or vase.", icon: Armchair },
  { value: "wall", title: "Wall", description: "Hangs on a vertical surface, like art, frames or a TV.", icon: Frame },
];

export function ArSettingsCard({ product, config }: { product: Product; config: ArConfig }) {
  const saveConfig = useSaveArConfig(product.id);
  const updateProduct = useUpdateProduct(product.projectId);

  const save = (patch: Partial<ArConfig>) =>
    saveConfig.mutate(patch, { onError: (error) => toast.error(getErrorMessage(error)) });

  // At least one platform must stay on, or AR could never start anywhere.
  const platformsOn = [config.webxr, config.sceneViewer, config.quickLook].filter(Boolean).length;
  const platform = (key: "webxr" | "sceneViewer" | "quickLook", label: string, description: string) => (
    <ToggleRow
      label={label}
      note={platformsOn === 1 && config[key] ? `${description} (At least one platform must stay on.)` : description}
      checked={config[key]}
      onChange={(checked) => (checked || platformsOn > 1) && save({ [key]: checked })}
    />
  );

  return (
    <div className="space-y-8">
      <PanelSection className="p-0" title="Offer AR" card={false}>
        <Card>
          <ToggleRow
            label="Offer AR for this product"
            note="When on, customers see a “View in your space” button on supported phones."
            checked={product.arEnabled}
            onChange={(checked) =>
              updateProduct.mutate(
                { id: product.id, input: { arEnabled: checked } },
                { onError: (error) => toast.error(getErrorMessage(error)) },
              )
            }
          />
        </Card>
      </PanelSection>

      <PanelSection className="p-0" title="Size in AR" note="Should customers be able to resize the product?" card={false}>
        <ChoiceCards label="Size in AR" options={SCALE_OPTIONS} value={config.scale} onChange={(scale) => save({ scale })} />
      </PanelSection>

      <PanelSection className="p-0" title="Where it goes" note="What kind of surface the product is placed on." card={false}>
        <ChoiceCards label="Placement" options={PLACEMENT_OPTIONS} value={config.placement} onChange={(placement) => save({ placement })} />
      </PanelSection>

      <PanelSection className="p-0"
        title="Phones to support"
        note="Keep these on unless you have a reason. The first one that works on a phone is used."
      >
        {platform("sceneViewer", "Android: Google Scene Viewer", "Google's AR app. Keeps products steadiest, so it's used first.")}
        {platform("webxr", "Android: in the browser", "A backup inside Chrome. Products can drift a little.")}
        {platform("quickLook", "iPhone and iPad", "Apple's AR Quick Look, opened from Safari.")}
        <p className="flex items-center gap-2 text-xs text-muted-foreground">
          <Smartphone className="size-3.5" aria-hidden /> Computers show the 3D view and a QR code instead.
        </p>
      </PanelSection>
    </div>
  );
}
