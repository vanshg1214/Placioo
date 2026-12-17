"use client";

import { CloudSun, Lightbulb, Plus, Sun, Trash2, Zap, type LucideIcon } from "lucide-react";

import {
  DropdownMenu,
  DropdownMenuContent,
  DropdownMenuItem,
  DropdownMenuTrigger,
} from "@/components/ui/dropdown-menu";
import { Switch } from "@/components/ui/switch";
import { Tooltip } from "@/components/ui/tooltip";
import type { Light, LightType } from "@/lib/editor/schema";
import { cn } from "@/lib/utils";
import { ColorField, Notice, PanelBody, PanelSection, SliderField, ToggleRow, Vec3Field } from "../controls";
import { useEditor, useEditorApi } from "../editor-context";

const TYPES: Record<LightType, { label: string; help: string; icon: LucideIcon; tile: string }> = {
  directional: {
    label: "Sun-like",
    help: "Parallel rays from one direction. Gives the clearest shadows.",
    icon: Sun,
    tile: "bg-secondary text-[#3a3a40]",
  },
  point: {
    label: "Bulb",
    help: "Glows outward from one spot, like a lamp.",
    icon: Lightbulb,
    tile: "bg-secondary text-[#3a3a40]",
  },
  hemisphere: {
    label: "Sky fill",
    help: "Soft light from above with a different colour from below.",
    icon: CloudSun,
    tile: "bg-secondary text-[#3a3a40]",
  },
  ambient: {
    label: "Even fill",
    help: "Light from everywhere equally. Brightens shadows; no direction.",
    icon: Zap,
    tile: "bg-secondary text-[#3a3a40]",
  },
};

const ORDER: LightType[] = ["directional", "point", "hemisphere", "ambient"];

function newLight(type: LightType): Light {
  const base = { id: crypto.randomUUID(), name: TYPES[type].label, enabled: true, color: "#ffffff" };
  switch (type) {
    case "ambient":
      return { ...base, type, intensity: 0.3 };
    case "hemisphere":
      return { ...base, type, intensity: 0.6, groundColor: "#8a8a8a" };
    case "directional":
      return { ...base, type, intensity: 1.5, position: [3, 5, 4], castShadow: true };
    case "point":
      return { ...base, type, intensity: 12, position: [1.5, 2, 1.5] };
  }
}

export function LightingPanel() {
  const { update } = useEditorApi();
  const lights = useEditor((state) => state.config.lights);

  /** Edits one light by id, merging bursts of slider changes into a single undo step. */
  function patch(id: string, change: (light: Light) => void, key: string) {
    update(
      (draft) => {
        const target = draft.lights.find((light) => light.id === id);
        if (target) change(target);
      },
      { coalesce: `light.${id}.${key}` },
    );
  }

  const addMenu = (
    <DropdownMenu>
      <DropdownMenuTrigger
        disabled={lights.length >= 8}
        render={
          <button
            type="button"
            className="flex h-7 items-center gap-1.5 rounded-md border px-2.5 text-xs font-medium transition-colors hover:bg-muted disabled:opacity-50"
          />
        }
      >
        <Plus className="size-3.5" aria-hidden /> Add light
      </DropdownMenuTrigger>
      <DropdownMenuContent align="end" className="w-72">
        {ORDER.map((type) => {
          const { label, help, icon: Icon, tile } = TYPES[type];
          return (
            <DropdownMenuItem
              key={type}
              onClick={() => update((draft) => void draft.lights.push(newLight(type)))}
              className="items-start gap-3 py-2"
            >
              <span className={cn("flex size-7 shrink-0 items-center justify-center rounded-md", tile)}>
                <Icon className="size-3.5" />
              </span>
              <span>
                <span className="block text-[0.8125rem] font-medium">{label}</span>
                <span className="block text-xs leading-snug text-muted-foreground">{help}</span>
              </span>
            </DropdownMenuItem>
          );
        })}
      </DropdownMenuContent>
    </DropdownMenu>
  );

  return (
    <PanelBody>
      <Notice>Lights shape the web viewer only. In AR, the room around the phone lights the product.</Notice>

      <PanelSection title={`Lights (${lights.length} of 8)`} action={addMenu}>
        {lights.length === 0 && (
          <p className="text-[0.8125rem] leading-relaxed text-muted-foreground">
            No lights yet. The model is lit by its reflections only.
          </p>
        )}
      </PanelSection>

      {lights.map((light) => {
        const { label, icon: Icon, tile } = TYPES[light.type];
        return (
          <section key={light.id} className="px-5 py-4">
            <div className="flex items-center gap-3">
              <span className={cn("flex size-8 shrink-0 items-center justify-center rounded-md", tile, !light.enabled && "opacity-50")}>
                <Icon className="size-4" aria-hidden />
              </span>
              <div className="min-w-0 flex-1">
                <p className={cn("truncate text-[0.8125rem] font-semibold", !light.enabled && "text-muted-foreground")}>{light.name}</p>
                <p className="text-xs text-muted-foreground">{label}</p>
              </div>
              <Switch
                checked={light.enabled}
                aria-label={`${light.name} on or off`}
                onCheckedChange={(checked) => patch(light.id, (l) => void (l.enabled = checked), "enabled")}
              />
              <Tooltip content="Remove light">
                <button
                  type="button"
                  aria-label={`Remove ${light.name}`}
                  onClick={() => update((draft) => void (draft.lights = draft.lights.filter((l) => l.id !== light.id)))}
                  className="flex size-7 items-center justify-center rounded-md text-muted-foreground transition-colors hover:bg-muted hover:text-destructive"
                >
                  <Trash2 className="size-3.5" aria-hidden />
                </button>
              </Tooltip>
            </div>

            {light.enabled && (
              <div className="mt-4 space-y-4">
                <SliderField
                  label="Brightness"
                  value={light.intensity}
                  min={0}
                  max={light.type === "point" ? 100 : light.type === "directional" ? 6 : 3}
                  step={light.type === "point" ? 0.5 : 0.05}
                  onChange={(value) => patch(light.id, (l) => void (l.intensity = value), "intensity")}
                />
                <ColorField
                  label={light.type === "hemisphere" ? "Sky colour" : "Colour"}
                  value={light.color}
                  onChange={(value) => patch(light.id, (l) => void (l.color = value), "color")}
                />
                {light.type === "hemisphere" && (
                  <ColorField
                    label="Ground colour"
                    hint="The colour of the light coming from below."
                    value={light.groundColor}
                    onChange={(value) => patch(light.id, (l) => l.type === "hemisphere" && void (l.groundColor = value), "ground")}
                  />
                )}
                {(light.type === "directional" || light.type === "point") && (
                  <Vec3Field
                    label="Position"
                    unit="m"
                    hint="Where the light is, relative to the middle of the floor."
                    value={light.position}
                    step={0.1}
                    onChange={(value) =>
                      patch(light.id, (l) => (l.type === "directional" || l.type === "point") && void (l.position = value), "position")
                    }
                  />
                )}
                {light.type === "directional" && (
                  <ToggleRow
                    label="Casts shadows"
                    description="The product throws a shadow from this light."
                    checked={light.castShadow}
                    onChange={(checked) => patch(light.id, (l) => l.type === "directional" && void (l.castShadow = checked), "shadow")}
                  />
                )}
              </div>
            )}
          </section>
        );
      })}
    </PanelBody>
  );
}
