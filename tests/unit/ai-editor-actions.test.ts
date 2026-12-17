import { describe, expect, it } from "vitest";

import {
  applyAiScene,
  describeScene,
  describeSceneChanges,
  parseSceneActions,
  sanitizeAiScene,
  type AiSceneOutput,
} from "@/lib/ai/editor-actions";
import type { Bounds } from "@/lib/editor/geometry";
import { createDefaultConfig } from "@/lib/editor/schema";

const nothing: AiSceneOutput = {
  environmentRotation: null,
  background: null,
  shadows: null,
  exposure: null,
  toneMapping: null,
  grid: null,
  lights: null,
  cameraView: null,
  fieldOfView: null,
  longestSideCm: null,
  rotationDeg: null,
  placeOnFloor: false,
  visibility: [],
};
const keys = new Set(["0:Body", "1:Aerator"]);
/** A 20 x 30 x 10 cm model floating 5 cm above the floor. */
const bounds: Bounds = { min: [-0.1, 0.05, -0.05], max: [0.1, 0.35, 0.05] };

describe("parseSceneActions", () => {
  it("reads each action's value and skips what it can't read", () => {
    const parsed = parseSceneActions([
      { action: "background", value: "#FFFFFF" },
      { action: "shadow", value: "0.4 3" },
      { action: "camera_view", value: "Front" },
      { action: "size", value: "85 cm" },
      { action: "rotation", value: "-90 0 0" },
      { action: "grid", value: "maybe" },
      { action: "lights", value: '[{"type":"directional","intensity":2,"position":[1,2,3]},{"type":"laser"}]' },
      { action: "hide_part", value: "1:Aerator" },
      { action: "show_part", value: "1:Aerator" },
    ]);
    expect(parsed).toMatchObject({
      background: { mode: "color", color: "#ffffff" },
      shadows: { enabled: true, opacity: 0.4, softness: 3 },
      cameraView: "front",
      longestSideCm: 85,
      rotationDeg: { x: -90, y: 0, z: 0 },
      grid: null,
    });
    expect(parsed?.lights).toHaveLength(1);
    expect(parsed?.lights?.[0]).toMatchObject({ type: "directional", intensity: 2, position: { x: 1, y: 2, z: 3 } });
    // The last instruction for a part wins.
    expect(sanitizeAiScene(parsed, keys)?.visibility).toEqual([{ key: "1:Aerator", visible: true }]);
  });

  it("returns null for no actions and ignores bad lights JSON", () => {
    expect(parseSceneActions([])).toBeNull();
    expect(parseSceneActions([{ action: "lights", value: "warm please" }])?.lights).toBeNull();
  });
});

describe("sanitizeAiScene", () => {
  it("returns null when nothing would change", () => {
    expect(sanitizeAiScene(null, keys)).toBeNull();
    expect(sanitizeAiScene(nothing, keys)).toBeNull();
  });

  it("clamps numbers and drops bad colours and unknown parts", () => {
    const changes = sanitizeAiScene(
      {
        ...nothing,
        environmentRotation: 270,
        background: { mode: "color", color: "white" },
        shadows: { enabled: true, opacity: 3, softness: -1 },
        exposure: 9,
        fieldOfView: 5,
        visibility: [
          { key: "1:Aerator", visible: false },
          { key: "9:Ghost", visible: false },
        ],
      },
      keys,
    );
    expect(changes).toEqual({
      environmentRotation: -90,
      background: { mode: "color", color: undefined },
      shadows: { enabled: true, opacity: 1, blur: 0 },
      exposure: 3,
      fieldOfView: 15,
      visibility: [{ key: "1:Aerator", visible: false }],
    });
  });

  it("builds a valid light list with fresh ids, at most eight", () => {
    const light = {
      type: "directional" as const,
      name: "Key",
      enabled: true,
      color: "#FFEEDD",
      intensity: 50,
      position: { x: 3, y: 5, z: 4 },
      castShadow: true,
      groundColor: "#000000",
    };
    const changes = sanitizeAiScene({ ...nothing, lights: Array.from({ length: 10 }, () => light) }, keys);
    expect(changes?.lights).toHaveLength(8);
    expect(changes?.lights?.[0]).toMatchObject({ type: "directional", color: "#ffeedd", intensity: 10, position: [3, 5, 4] });
    expect(new Set(changes?.lights?.map((l) => l.id)).size).toBe(8);
  });
});

describe("applyAiScene", () => {
  it("applies look changes and hides parts", () => {
    const draft = createDefaultConfig();
    applyAiScene(
      draft,
      { background: { mode: "color", color: "#ffffff" }, exposure: 1.2, grid: true, visibility: [{ key: "1:Aerator", visible: false }] },
      bounds,
    );
    expect(draft.background).toEqual({ mode: "color", color: "#ffffff" });
    expect(draft.render.exposure).toBe(1.2);
    expect(draft.view.grid).toBe(true);
    expect(draft.materials["1:Aerator"]).toEqual({ visible: false });

    applyAiScene(draft, { visibility: [{ key: "1:Aerator", visible: true }] }, bounds);
    expect(draft.materials["1:Aerator"]).toBeUndefined();
  });

  it("resizes to the longest side and rests the model on the floor", () => {
    const draft = createDefaultConfig();
    applyAiScene(draft, { longestSideCm: 60 }, bounds);
    expect(draft.transform.scale).toBeCloseTo(2);
    // The base was 5 cm up; scaled to 10 cm, it is moved back down to the floor.
    expect(draft.transform.position[1]).toBeCloseTo(-0.1);
  });
});

describe("describeScene / describeSceneChanges", () => {
  it("reports size in centimetres and hidden parts", () => {
    const config = createDefaultConfig();
    config.materials["1:Aerator"] = { visible: false };
    const state = describeScene(config, [0.2, 0.3, 0.1]);
    expect(state.sizeCm).toEqual([20, 30, 10]);
    expect(state.hidden).toEqual(["1:Aerator"]);
    expect(state.lights).toHaveLength(1);
  });

  it("labels changes in plain words", () => {
    const labels = describeSceneChanges(
      { background: { mode: "transparent" }, cameraView: "front", longestSideCm: 85, visibility: [{ key: "1:Aerator", visible: false }] },
      new Map([["1:Aerator", "Aerator"]]),
    );
    expect(labels).toEqual(["Background clear", "Front camera", "Longest side 85 cm", "Hid Aerator"]);
  });
});
