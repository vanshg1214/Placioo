"use client";

import { useState } from "react";

import { Segmented } from "../controls";
import { EnvironmentPanel } from "./environment-panel";
import { LightingPanel } from "./lighting-panel";
import { PresetsPanel } from "./presets-panel";

type SceneTab = "environment" | "lights" | "looks";

const TABS: ReadonlyArray<{ value: SceneTab; label: string }> = [
  { value: "environment", label: "Environment" },
  { value: "lights", label: "Lights" },
  { value: "looks", label: "Saved looks" },
];

/** Everything around the product: reflections and background, lights, and reusable looks. */
export function ScenePanel() {
  const [tab, setTab] = useState<SceneTab>("environment");

  return (
    <>
      <div className="shrink-0 border-b px-5 py-3">
        <Segmented label="Scene settings" options={TABS} value={tab} onChange={setTab} />
      </div>
      <div className="editor-scroll min-h-0 flex-1 overflow-y-auto">
        {tab === "environment" && <EnvironmentPanel />}
        {tab === "lights" && <LightingPanel />}
        {tab === "looks" && <PresetsPanel />}
      </div>
    </>
  );
}
