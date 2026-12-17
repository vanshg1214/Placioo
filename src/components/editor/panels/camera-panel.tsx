"use client";

import { RotateCcw } from "lucide-react";

import { CAMERA_VIEWS } from "@/lib/editor/geometry";
import { PanelBody, PanelSection, SliderField } from "../controls";
import { useEditor, useEditorApi, useScene } from "../editor-context";

const fmt = (values: readonly number[]) => values.map((v) => v.toFixed(2)).join(", ");

export function CameraPanel() {
  const { update } = useEditorApi();
  const camera = useEditor((state) => state.config.camera);
  const setView = useScene((state) => state.setView);
  const saved = camera.position && camera.target;

  return (
    <PanelBody>
      <PanelSection title="Angle" info="Jump to a standard angle, or drag in the viewport. The view you leave is saved and is how the product opens.">
        <div className="grid grid-cols-3 gap-1.5">
          {CAMERA_VIEWS.map((view) => (
            <button
              key={view.id}
              type="button"
              disabled={!setView}
              onClick={() => setView?.(view.id)}
              className="h-8 rounded-md border text-xs font-medium text-[#3a3a40] outline-none transition-colors hover:border-[#cfcfd4] hover:bg-muted focus-visible:ring-2 focus-visible:ring-brand disabled:opacity-50"
            >
              {view.label}
            </button>
          ))}
        </div>
      </PanelSection>

      <PanelSection title="Lens">
        <SliderField
          label="Field of view"
          hint="Lower is a flatter, zoomed-in look (about 25° suits most products). Higher exaggerates depth."
          value={camera.fov}
          min={15}
          max={80}
          step={1}
          display="degrees"
          onChange={(value) => update((d) => void (d.camera.fov = value), { coalesce: "camera.fov" })}
        />
      </PanelSection>

      <PanelSection
        title="Opening view"
        info="How the product opens for you and your customers."
        action={
          saved ? (
            <button
              type="button"
              onClick={() =>
                update((draft) => {
                  draft.camera.position = null;
                  draft.camera.target = null;
                })
              }
              className="flex h-7 items-center gap-1.5 rounded-md px-2 text-xs font-medium text-muted-foreground transition-colors hover:bg-muted hover:text-foreground"
            >
              <RotateCcw className="size-3.5" aria-hidden /> Use automatic
            </button>
          ) : undefined
        }
      >
        {saved ? (
          <dl className="space-y-1.5 text-xs">
            <div className="flex justify-between gap-3">
              <dt className="text-muted-foreground">Camera at</dt>
              <dd className="font-medium tabular-nums">{fmt(camera.position!)} m</dd>
            </div>
            <div className="flex justify-between gap-3">
              <dt className="text-muted-foreground">Looking at</dt>
              <dd className="font-medium tabular-nums">{fmt(camera.target!)} m</dd>
            </div>
          </dl>
        ) : (
          <p className="text-xs leading-relaxed text-muted-foreground">Automatic. The product opens framed to fit.</p>
        )}
      </PanelSection>
    </PanelBody>
  );
}
