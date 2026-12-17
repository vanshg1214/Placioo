"use client";

import {
  ENVIRONMENT_PRESETS,
  type BackgroundMode,
  type EnvironmentPreset,
  type ToneMappingName,
} from "@/lib/editor/schema";
import { Tooltip } from "@/components/ui/tooltip";
import { cn } from "@/lib/utils";
import { ColorField, FieldLabel, PanelBody, PanelSection, Segmented, SliderField, ToggleRow } from "../controls";
import { useEditor, useEditorApi } from "../editor-context";

/** Sky and ground colours, used to draw each environment as a reflective ball. */
const PRESETS: Record<EnvironmentPreset, { label: string; hint: string; swatch: [string, string] }> = {
  neutral: { label: "Neutral", hint: "Even studio light. Works offline.", swatch: ["#f4f4f4", "#a9a9ab"] },
  studio: { label: "Studio", hint: "Soft boxes for clean shots.", swatch: ["#ffffff", "#7d7f86"] },
  city: { label: "City", hint: "Urban reflections, cool tones.", swatch: ["#7c8bab", "#2a3247"] },
  sunset: { label: "Sunset", hint: "Warm, low sun.", swatch: ["#ffb877", "#7a3b5e"] },
  dawn: { label: "Dawn", hint: "Soft morning light.", swatch: ["#ffdcc7", "#9db6d8"] },
  warehouse: { label: "Warehouse", hint: "Bright overhead light.", swatch: ["#ddd8cb", "#7b7e86"] },
  park: { label: "Park", hint: "Open sky and greenery.", swatch: ["#c5e8ac", "#4d8849"] },
};

const BACKGROUNDS: ReadonlyArray<{ value: BackgroundMode; label: string }> = [
  { value: "color", label: "Colour" },
  { value: "transparent", label: "Clear" },
  { value: "environment", label: "Scenery" },
];

const TONE_MAPPINGS: ReadonlyArray<{ value: ToneMappingName; label: string }> = [
  { value: "neutral", label: "True colour" },
  { value: "aces", label: "Cinematic" },
  { value: "none", label: "Raw" },
];

/** A chrome ball lit by the environment: sky above the horizon, ground below. */
function EnvironmentBall({ sky, ground }: { sky: string; ground: string }) {
  return (
    <span
      aria-hidden
      className="block size-11 rounded-full ring-1 ring-black/10 ring-inset"
      style={{
        background: [
          "radial-gradient(circle at 34% 26%, rgba(255,255,255,0.95) 0%, rgba(255,255,255,0) 18%)",
          "radial-gradient(circle at 50% 50%, rgba(0,0,0,0) 55%, rgba(0,0,0,0.28) 100%)",
          `linear-gradient(180deg, ${sky} 0%, color-mix(in oklab, ${sky}, white 25%) 46%, color-mix(in oklab, ${ground}, black 30%) 54%, ${ground} 100%)`,
        ].join(", "),
      }}
    />
  );
}

export function EnvironmentPanel() {
  const { update } = useEditorApi();
  const environment = useEditor((state) => state.config.environment);
  const background = useEditor((state) => state.config.background);
  const shadows = useEditor((state) => state.config.shadows);
  const render = useEditor((state) => state.config.render);
  const grid = useEditor((state) => state.config.view.grid);

  return (
    <PanelBody>
      <PanelSection title="Reflections" info="The light and reflections around the product. Metal and glossy finishes look dull without one.">
        <div className="grid grid-cols-4 gap-x-1 gap-y-3">
          {ENVIRONMENT_PRESETS.map((preset) => {
            const active = environment.preset === preset;
            const { label, hint, swatch } = PRESETS[preset];
            return (
              <Tooltip key={preset} content={hint}>
                <button
                  type="button"
                  aria-pressed={active}
                  aria-label={`${label}. ${hint}`}
                  onClick={() => update((draft) => void (draft.environment.preset = preset))}
                  className="group flex flex-col items-center gap-1.5 rounded-lg py-1 outline-none focus-visible:ring-2 focus-visible:ring-brand"
                >
                  <span className={cn("rounded-full p-0.5 ring-2 transition-[box-shadow]", active ? "ring-brand" : "ring-transparent group-hover:ring-border")}>
                    <EnvironmentBall sky={swatch[0]} ground={swatch[1]} />
                  </span>
                  <span className={cn("text-[0.6875rem] leading-tight", active ? "font-medium text-foreground" : "text-[#55555c]")}>{label}</span>
                </button>
              </Tooltip>
            );
          })}
        </div>
        <SliderField
          label="Strength"
          hint="How strong the surrounding light is."
          value={environment.intensity}
          min={0}
          max={3}
          step={0.05}
          onChange={(value) => update((d) => void (d.environment.intensity = value), { coalesce: "env.intensity" })}
        />
        <SliderField
          label="Rotation"
          hint="Turns the environment around the product to move reflections."
          value={environment.rotation}
          min={-180}
          max={180}
          step={1}
          display="degrees"
          onChange={(value) => update((d) => void (d.environment.rotation = value), { coalesce: "env.rotation" })}
        />
      </PanelSection>

      <PanelSection title="Background" info="What appears behind the product, here and on its public page.">
        <Segmented
          label="Background"
          options={BACKGROUNDS}
          value={background.mode}
          onChange={(mode) => update((draft) => void (draft.background.mode = mode))}
        />
        {background.mode === "color" && (
          <ColorField
            label="Colour"
            value={background.color}
            onChange={(value) => update((d) => void (d.background.color = value), { coalesce: "bg.color" })}
          />
        )}
        {background.mode === "environment" && environment.preset === "neutral" && (
          <p className="text-xs leading-relaxed text-muted-foreground">Neutral has no scenery to show. Pick another reflection, or use a colour.</p>
        )}
        {background.mode === "transparent" && (
          <p className="text-xs leading-relaxed text-muted-foreground">On its public page and embeds, the page&apos;s own background shows through.</p>
        )}
      </PanelSection>

      <PanelSection title="Ground">
        <ToggleRow
          label="Contact shadow"
          description="A soft shadow under the product."
          checked={shadows.enabled}
          onChange={(checked) => update((draft) => void (draft.shadows.enabled = checked))}
        />
        {shadows.enabled && (
          <>
            <SliderField
              label="Shadow strength"
              value={shadows.opacity}
              min={0}
              max={1}
              step={0.02}
              display="percent"
              onChange={(value) => update((d) => void (d.shadows.opacity = value), { coalesce: "shadow.opacity" })}
            />
            <SliderField
              label="Shadow softness"
              hint="Higher is blurrier."
              value={shadows.blur}
              min={0}
              max={8}
              step={0.1}
              onChange={(value) => update((d) => void (d.shadows.blur = value), { coalesce: "shadow.blur" })}
            />
          </>
        )}
        <ToggleRow
          label="Grid"
          description="Helps judge size. Only visible while editing."
          checked={grid}
          onChange={(checked) => update((draft) => void (draft.view.grid = checked))}
        />
      </PanelSection>

      <PanelSection title="Picture">
        <SliderField
          label="Exposure"
          hint="Overall brightness of the picture."
          value={render.exposure}
          min={0.2}
          max={3}
          step={0.05}
          onChange={(value) => update((d) => void (d.render.exposure = value), { coalesce: "render.exposure" })}
        />
        <div className="space-y-2">
          <FieldLabel
            label="Colour rendering"
            hint="True colour keeps product colours accurate and matches the published viewer. Cinematic is more dramatic but shifts colours."
          />
          <Segmented
            label="Colour rendering"
            options={TONE_MAPPINGS}
            value={render.toneMapping}
            onChange={(toneMapping) => update((draft) => void (draft.render.toneMapping = toneMapping))}
          />
        </div>
      </PanelSection>
    </PanelBody>
  );
}
