"use client";

import { Anchor, RotateCcw } from "lucide-react";
import { useMemo, useState } from "react";

import { Button } from "@/components/ui/button";
import {
  groundedPosition,
  scaleForLargestDimension,
  sizeOf,
  transformedBounds,
} from "@/lib/editor/geometry";
import type { TransformConfig } from "@/lib/editor/schema";
import { dimensionParts } from "@/lib/utils/format";
import { Disclosure, FieldLabel, NumberField, PanelBody, PanelSection, Vec3Field } from "../controls";
import { useEditor, useEditorApi, useScene } from "../editor-context";

const IDENTITY: TransformConfig = { position: [0, 0, 0], rotation: [0, 0, 0], scale: 1 };

export function TransformPanel() {
  const { update } = useEditorApi();
  const transform = useEditor((state) => state.config.transform);
  const nativeBounds = useScene((state) => state.nativeBounds);

  const worldSize = useMemo(
    () => (nativeBounds ? sizeOf(transformedBounds(nativeBounds, transform)) : null),
    [nativeBounds, transform],
  );
  const parts = worldSize ? dimensionParts(worldSize) : null;

  // Centimetres are the natural unit for products; the model's own units are metres.
  const [targetCm, setTargetCm] = useState("");
  const parsedTarget = Number(targetCm);
  const canApplySize = Boolean(nativeBounds) && targetCm.trim() !== "" && Number.isFinite(parsedTarget) && parsedTarget > 0;

  function applySize() {
    if (!nativeBounds || !canApplySize) return;
    update((draft) => {
      draft.transform.scale = scaleForLargestDimension(nativeBounds, draft.transform, parsedTarget / 100);
    });
    setTargetCm("");
  }

  const isIdentity =
    transform.scale === 1 && transform.position.every((v) => v === 0) && transform.rotation.every((v) => v === 0);

  return (
    <PanelBody>
      <PanelSection title="Real-world size" info="AR shows the product at exactly this size, so make sure it matches the real thing.">
        <dl className="grid grid-cols-3 divide-x rounded-lg border">
          {(["Width", "Height", "Depth"] as const).map((name, index) => (
            <div key={name} className="px-3 py-2.5">
              <dt className="text-xs text-muted-foreground">{name}</dt>
              <dd className="mt-0.5 text-[0.9375rem] font-semibold tabular-nums">
                {parts ? parts.values[index] : "–"}
                <span className="ml-1 text-xs font-normal text-muted-foreground">{parts?.unit ?? ""}</span>
              </dd>
            </div>
          ))}
        </dl>

        <form
          className="space-y-2"
          onSubmit={(event) => {
            event.preventDefault();
            applySize();
          }}
        >
          <FieldLabel
            htmlFor="target-size"
            label="Longest side"
            hint="Type the real length of the product's longest side. The model scales evenly, so its proportions never change."
          />
          <div className="flex gap-2">
            <div className="relative flex-1">
              <input
                id="target-size"
                inputMode="decimal"
                value={targetCm}
                onChange={(event) => setTargetCm(event.target.value)}
                placeholder={parts ? `e.g. ${Math.round(Math.max(...(worldSize ?? [0])) * 100)}` : "e.g. 85"}
                className="h-8 w-full rounded-md border border-input bg-background pr-9 pl-2.5 text-[0.8125rem] tabular-nums outline-none transition-[border-color,box-shadow] hover:border-[#c4c4ca] focus-visible:border-brand focus-visible:ring-3 focus-visible:ring-brand/15"
              />
              <span className="pointer-events-none absolute top-1/2 right-2.5 -translate-y-1/2 text-xs text-muted-foreground">cm</span>
            </div>
            <Button type="submit" size="sm" disabled={!canApplySize} className="h-8 px-3">
              Resize
            </Button>
          </div>
        </form>
      </PanelSection>

      <PanelSection title="Placement" info="AR places a product by its base. If it floats above or sinks below the floor, it looks wrong.">
        <button
          type="button"
          disabled={!nativeBounds}
          onClick={() =>
            nativeBounds &&
            update((draft) => {
              draft.transform.position = groundedPosition(nativeBounds, draft.transform);
            })
          }
          className="flex w-full items-center gap-3 rounded-lg border px-3 py-2.5 text-left outline-none transition-colors hover:border-[#cfcfd4] hover:bg-muted focus-visible:ring-2 focus-visible:ring-brand disabled:opacity-50"
        >
          <span className="flex size-7 shrink-0 items-center justify-center rounded-md bg-secondary text-[#3a3a40]">
            <Anchor className="size-3.5" aria-hidden />
          </span>
          <span>
            <span className="block text-[0.8125rem] font-medium">Sit on the floor</span>
            <span className="block text-xs text-muted-foreground">Centre the model and rest its base on the ground</span>
          </span>
        </button>
      </PanelSection>

      <Disclosure title="Position, rotation and scale" description="Exact values">
        <Vec3Field
          label="Position"
          unit="m"
          value={transform.position}
          step={0.01}
          onChange={(value) => update((d) => void (d.transform.position = value), { coalesce: "transform.position" })}
        />
        <Vec3Field
          label="Rotation"
          unit="°"
          value={transform.rotation}
          step={1}
          onChange={(value) => update((d) => void (d.transform.rotation = value), { coalesce: "transform.rotation" })}
        />
        <NumberField
          label="Scale"
          hint="1 is the original size. 2 is twice as big."
          value={transform.scale}
          step={0.01}
          min={0.0001}
          max={10_000}
          onChange={(value) => update((d) => void (d.transform.scale = value), { coalesce: "transform.scale" })}
        />
        <button
          type="button"
          disabled={isIdentity}
          onClick={() => update((draft) => void (draft.transform = structuredClone(IDENTITY)))}
          className="flex h-8 w-full items-center justify-center gap-1.5 rounded-md text-xs font-medium text-muted-foreground transition-colors hover:bg-muted hover:text-foreground disabled:opacity-40"
        >
          <RotateCcw className="size-3.5" aria-hidden /> Reset position, rotation and scale
        </button>
      </Disclosure>
    </PanelBody>
  );
}
