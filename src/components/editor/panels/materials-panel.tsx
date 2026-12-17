"use client";

import { Eye, EyeOff, MousePointerClick, RotateCcw } from "lucide-react";

import { Tooltip } from "@/components/ui/tooltip";
import { effectiveValue, pruneOverride, type MaterialEntry } from "@/lib/editor/materials";
import type { MaterialOverride, MaterialProp } from "@/lib/editor/schema";
import { cn } from "@/lib/utils";
import { ColorField, Disclosure, Notice, PanelBody, PanelSection, SliderField } from "../controls";
import { useEditor, useEditorApi, useScene } from "../editor-context";
import { MaterialBall } from "../material-ball";

/** One-click starting points. Each sets colour, roughness and metalness together. */
const FINISHES: ReadonlyArray<{ name: string; baseColor: string; roughness: number; metalness: number }> = [
  { name: "Chrome", baseColor: "#c4c5c5", roughness: 0.05, metalness: 1 },
  { name: "Stainless steel", baseColor: "#cfccc6", roughness: 0.16, metalness: 1 },
  { name: "Brushed brass", baseColor: "#c9a45c", roughness: 0.32, metalness: 1 },
  { name: "Copper", baseColor: "#c98b64", roughness: 0.25, metalness: 1 },
  { name: "Matte black", baseColor: "#232325", roughness: 0.72, metalness: 0.3 },
  { name: "Gloss white", baseColor: "#f2f2f0", roughness: 0.12, metalness: 0 },
  { name: "Rubber", baseColor: "#1b1b1c", roughness: 0.92, metalness: 0 },
  { name: "Oak", baseColor: "#b58a5a", roughness: 0.6, metalness: 0 },
];

const ROW =
  "flex w-full items-center gap-3 rounded-lg px-2.5 py-2 text-left outline-none transition-colors focus-visible:ring-2 focus-visible:ring-brand";

export function MaterialsPanel() {
  const { update, bridge } = useEditorApi();
  const entries = useScene((state) => state.entries);
  const ready = useScene((state) => state.ready);
  const selectedKey = useScene((state) => state.selectedMaterialKey);
  const overrides = useEditor((state) => state.config.materials);

  // With one material there is nothing to choose; otherwise the user picks a part (here or on the model).
  const selected = entries.find((entry) => entry.key === selectedKey) ?? (entries.length === 1 ? entries[0] : undefined);
  const selectedOverride = selected ? overrides[selected.key] : undefined;
  const modifiedCount = entries.filter((entry) => overrides[entry.key]).length;

  /** Applies one or more properties as a single undo step. */
  function setProps(entry: MaterialEntry, patch: MaterialOverride, coalesce?: string) {
    update(
      (draft) => {
        const next = pruneOverride(entry, { ...(draft.materials[entry.key] ?? {}), ...patch });
        // An override equal to the original is not an override: remove it so "edited" stays truthful.
        if (Object.keys(next).length > 0) draft.materials[entry.key] = next;
        else delete draft.materials[entry.key];
      },
      coalesce ? { coalesce } : undefined,
    );
  }
  const setProp = <P extends MaterialProp>(entry: MaterialEntry, prop: P, value: NonNullable<MaterialOverride[P]>) =>
    setProps(entry, { [prop]: value }, `material.${entry.key}.${prop}`);

  const resetOne = (entry: MaterialEntry) => update((draft) => void delete draft.materials[entry.key]);

  if (!ready) {
    return <p className="px-5 py-5 text-[0.8125rem] text-muted-foreground">Loading the model…</p>;
  }
  if (entries.length === 0) {
    return (
      <p className="px-5 py-5 text-[0.8125rem] leading-relaxed text-muted-foreground">
        This model has no editable materials. Unlit materials are left exactly as they are.
      </p>
    );
  }

  const value = <P extends MaterialProp>(prop: P) => effectiveValue(selected!, selectedOverride, prop);

  return (
    <PanelBody>
      <PanelSection
        title={`Parts (${entries.length})`}
        info="A material can cover several parts of the model. Click a part on the model to select it."
        action={
          modifiedCount > 0 ? (
            <button
              type="button"
              onClick={() => update((draft) => void (draft.materials = {}))}
              className="flex h-7 items-center gap-1.5 rounded-md px-2 text-xs font-medium text-muted-foreground transition-colors hover:bg-muted hover:text-foreground"
            >
              <RotateCcw className="size-3.5" aria-hidden /> Reset all
            </button>
          ) : undefined
        }
      >
        <ul className="-mx-2.5 -my-1 space-y-0.5">
          {entries.map((entry) => {
            const active = entry.key === selected?.key;
            const override = overrides[entry.key];
            const hidden = override?.visible === false;
            return (
              <li key={entry.key}>
                <button
                  type="button"
                  aria-pressed={active}
                  onClick={() => bridge.getState().selectMaterial(active && entries.length > 1 ? null : entry.key)}
                  className={cn(ROW, active ? "bg-brand-soft" : "hover:bg-muted")}
                >
                  <MaterialBall
                    color={effectiveValue(entry, override, "baseColor")}
                    roughness={effectiveValue(entry, override, "roughness")}
                    metalness={effectiveValue(entry, override, "metalness")}
                    opacity={hidden ? 0.35 : 1}
                    className="size-7"
                  />
                  <span className="min-w-0 flex-1">
                    <span className={cn("block truncate text-[0.8125rem] font-medium", hidden && "text-muted-foreground line-through")}>
                      {entry.name}
                    </span>
                    <span className="block text-xs text-muted-foreground">
                      {entry.meshes.length} {entry.meshes.length === 1 ? "part" : "parts"}
                    </span>
                  </span>
                  {override && (
                    <Tooltip content="Edited">
                      <span className="size-1.5 shrink-0 rounded-full bg-brand" aria-label="Edited" />
                    </Tooltip>
                  )}
                </button>
              </li>
            );
          })}
        </ul>
      </PanelSection>

      {!selected ? (
        <div className="flex flex-col items-center px-8 py-10 text-center">
          <MousePointerClick className="size-5 text-[#a1a1a8]" aria-hidden />
          <p className="mt-3 text-[0.8125rem] font-medium">Select a part to edit its finish</p>
          <p className="mt-1 text-xs leading-relaxed text-muted-foreground">Pick one above, or click it on the model.</p>
        </div>
      ) : (
        <>
          <section className="flex items-center gap-3 bg-muted/60 px-5 py-4">
            <MaterialBall color={value("baseColor")} roughness={value("roughness")} metalness={value("metalness")} className="size-10" />
            <div className="min-w-0 flex-1">
              <p className="truncate text-sm font-semibold">{selected.name}</p>
              <p className="text-xs text-muted-foreground">{selectedOverride ? "Edited" : "As in your file"}</p>
            </div>
            <Tooltip content={value("visible") ? "Hide this material" : "Show this material"}>
              <button
                type="button"
                aria-pressed={!value("visible")}
                aria-label={value("visible") ? "Hide this material" : "Show this material"}
                onClick={() => setProp(selected, "visible", !value("visible"))}
                className="flex size-8 items-center justify-center rounded-md text-muted-foreground transition-colors hover:bg-background hover:text-foreground"
              >
                {value("visible") ? <Eye className="size-4" aria-hidden /> : <EyeOff className="size-4" aria-hidden />}
              </button>
            </Tooltip>
            <Tooltip content="Reset to the original">
              <button
                type="button"
                disabled={!selectedOverride}
                aria-label={`Reset ${selected.name}`}
                onClick={() => resetOne(selected)}
                className="flex size-8 items-center justify-center rounded-md text-muted-foreground transition-colors hover:bg-background hover:text-foreground disabled:opacity-35"
              >
                <RotateCcw className="size-4" aria-hidden />
              </button>
            </Tooltip>
          </section>

          <PanelSection title="Finish presets" info="A starting point. Fine-tune colour and finish below.">
            <div className="grid grid-cols-4 gap-x-2 gap-y-3">
              {FINISHES.map((finish) => {
                const current =
                  value("baseColor") === finish.baseColor &&
                  Math.abs(value("roughness") - finish.roughness) < 0.005 &&
                  Math.abs(value("metalness") - finish.metalness) < 0.005;
                return (
                  <button
                    key={finish.name}
                    type="button"
                    aria-pressed={current}
                    onClick={() =>
                      setProps(selected, { baseColor: finish.baseColor, roughness: finish.roughness, metalness: finish.metalness })
                    }
                    className="group flex flex-col items-center gap-1.5 rounded-lg py-1 outline-none focus-visible:ring-2 focus-visible:ring-brand"
                  >
                    <span className={cn("rounded-full p-0.5 ring-2 transition-[box-shadow]", current ? "ring-brand" : "ring-transparent group-hover:ring-border")}>
                      <MaterialBall color={finish.baseColor} roughness={finish.roughness} metalness={finish.metalness} className="block size-9" />
                    </span>
                    <span className="text-[0.6875rem] leading-tight text-[#55555c]">{finish.name}</span>
                  </button>
                );
              })}
            </div>
          </PanelSection>

          <PanelSection title="Surface">
            <ColorField
              label="Colour"
              hint={selected.hasTexture ? "This material has a texture. The colour tints it; white leaves it unchanged." : undefined}
              value={value("baseColor")}
              onChange={(next) => setProp(selected, "baseColor", next)}
            />
            <SliderField
              label="Roughness"
              hint="Low is shiny like polished metal. High is matte like chalk."
              value={value("roughness")}
              min={0}
              max={1}
              step={0.01}
              onChange={(next) => setProp(selected, "roughness", next)}
            />
            <SliderField
              label="Metalness"
              hint="0 for plastic, wood and fabric. 1 for bare metal."
              value={value("metalness")}
              min={0}
              max={1}
              step={0.01}
              onChange={(next) => setProp(selected, "metalness", next)}
            />
            <SliderField
              label="Opacity"
              hint="Lower makes the material see-through."
              value={value("opacity")}
              min={0}
              max={1}
              step={0.01}
              display="percent"
              onChange={(next) => setProp(selected, "opacity", next)}
            />
          </PanelSection>

          <Disclosure title="Glow" description="Make the material give off its own light">
            <ColorField
              label="Glow colour"
              hint="Black means no glow."
              value={value("emissive")}
              onChange={(next) => setProp(selected, "emissive", next)}
            />
            <SliderField
              label="Strength"
              value={value("emissiveIntensity")}
              min={0}
              max={5}
              step={0.05}
              onChange={(next) => setProp(selected, "emissiveIntensity", next)}
            />
          </Disclosure>

          {selected.extras.length > 0 && (
            <Notice>
              Also uses {selected.extras.join(", ")}, kept as in your file. These may be simplified in iPhone AR.
            </Notice>
          )}
        </>
      )}
    </PanelBody>
  );
}
