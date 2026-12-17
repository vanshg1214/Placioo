import { describe, expect, it } from "vitest";

import { buildMaterialsUserText } from "@/lib/ai/material-prompt";
import {
  aiMaterialsRequestSchema,
  applyAiMaterials,
  sanitizeAiMaterials,
  type AiMaterialSlot,
  type AiMaterialsOutput,
  type AiMaterialsRequest,
} from "@/lib/ai/materials";
import type { MaterialSnapshot } from "@/lib/editor/materials";
import { createDefaultConfig } from "@/lib/editor/schema";

const original: MaterialSnapshot = {
  baseColor: "#808080",
  roughness: 0.6,
  metalness: 0,
  emissive: "#000000",
  emissiveIntensity: 1,
  opacity: 1,
  transparent: false,
};

const slot = (key: string, name: string): AiMaterialSlot => ({
  key,
  name,
  parts: [name],
  size: [0.1, 0.2, 0.05],
  hasTexture: false,
  current: { baseColor: "#808080", roughness: 0.6, metalness: 0, emissive: "#000000", emissiveIntensity: 1, opacity: 1 },
});

const materials = [slot("0:Body", "Body"), slot("1:Aerator", "Aerator")];

const chrome = (key: string, extra: Partial<AiMaterialsOutput["materials"][number]> = {}) => ({
  key,
  baseColor: "#C4C5C5",
  roughness: 0.05,
  metalness: 1,
  opacity: 1,
  emissive: "#000000",
  emissiveIntensity: 1,
  note: "Polished chrome",
  ...extra,
});

const output = (items: AiMaterialsOutput["materials"], environment: AiMaterialsOutput["environment"] = null): AiMaterialsOutput => ({
  summary: "Made the tap body polished chrome.",
  materials: items,
  environment,
  actions: [],
  warnings: [],
});

describe("sanitizeAiMaterials", () => {
  it("turns a valid answer into overrides", () => {
    const result = sanitizeAiMaterials(output([chrome("0:Body")], { preset: "city", intensity: 1.2 }), { materials });
    expect(result.changes).toEqual([
      {
        key: "0:Body",
        name: "Body",
        note: "Polished chrome",
        override: { baseColor: "#c4c5c5", roughness: 0.05, metalness: 1, opacity: 1, emissive: "#000000", emissiveIntensity: 1 },
      },
    ]);
    expect(result.environment).toEqual({ preset: "city", intensity: 1.2 });
  });

  it("drops slots the model made up and duplicates", () => {
    const result = sanitizeAiMaterials(output([chrome("9:Ghost"), chrome("0:Body"), chrome("0:Body", { roughness: 0.9 })]), { materials });
    expect(result.changes.map((c) => c.key)).toEqual(["0:Body"]);
    expect(result.changes[0].override.roughness).toBe(0.05);
  });

  it("respects 'only change the selected part'", () => {
    const result = sanitizeAiMaterials(output([chrome("0:Body"), chrome("1:Aerator")]), { materials, onlyKeys: ["1:Aerator"] });
    expect(result.changes.map((c) => c.key)).toEqual(["1:Aerator"]);
  });

  it("clamps numbers to the editor's ranges and ignores bad colours", () => {
    const result = sanitizeAiMaterials(
      output([chrome("0:Body", { roughness: -2, metalness: 7, opacity: 0, emissiveIntensity: 99, baseColor: "silver", emissive: "#12" })], {
        preset: "studio",
        intensity: 50,
      }),
      { materials },
    );
    const { override } = result.changes[0];
    expect(override).toMatchObject({ roughness: 0, metalness: 1, opacity: 0.05, emissiveIntensity: 10 });
    expect(override.baseColor).toBeUndefined();
    expect(override.emissive).toBeUndefined();
    expect(result.environment?.intensity).toBe(3);
  });
});

describe("applyAiMaterials", () => {
  const originals = new Map([
    ["0:Body", original],
    ["1:Aerator", original],
  ]);

  it("applies every change and the environment in one draft", () => {
    const draft = createDefaultConfig();
    const result = sanitizeAiMaterials(output([chrome("0:Body")], { preset: "city", intensity: 1.2 }), { materials });
    applyAiMaterials(draft, result, originals);
    expect(draft.materials["0:Body"]).toEqual({ baseColor: "#c4c5c5", roughness: 0.05, metalness: 1 });
    expect(draft.environment.preset).toBe("city");
    expect(draft.environment.intensity).toBe(1.2);
  });

  it("leaves no override when the answer equals the original, and keeps a hidden part hidden", () => {
    const draft = createDefaultConfig();
    draft.materials["1:Aerator"] = { visible: false, roughness: 0.2 };
    draft.materials["0:Body"] = { roughness: 0.1 };
    const same = { ...chrome("0:Body"), baseColor: "#808080", roughness: 0.6, metalness: 0 };
    applyAiMaterials(draft, sanitizeAiMaterials(output([same, chrome("1:Aerator")]), { materials }), originals);
    expect(draft.materials["0:Body"]).toBeUndefined();
    expect(draft.materials["1:Aerator"]).toMatchObject({ visible: false, metalness: 1 });
  });

  it("skips slots the live model no longer has", () => {
    const draft = createDefaultConfig();
    applyAiMaterials(draft, sanitizeAiMaterials(output([chrome("1:Aerator")]), { materials }), new Map([["0:Body", original]]));
    expect(draft.materials).toEqual({});
  });
});

describe("request validation and prompt", () => {
  const request: AiMaterialsRequest = {
    projectId: "00000000-0000-4000-8000-000000000001",
    productId: "00000000-0000-4000-8000-000000000002",
    productName: "Kitchen tap",
    prompt: "  Make this tap silver stainless steel with reflections  ",
    image: "data:image/jpeg;base64,/9j/4AAQ",
    materials,
    environment: { preset: "neutral", intensity: 1 },
  };

  it("accepts a well-formed request and trims the prompt", () => {
    const parsed = aiMaterialsRequestSchema.parse(request);
    expect(parsed.prompt).toBe("Make this tap silver stainless steel with reflections");
  });

  it("rejects non-JPEG images and empty prompts", () => {
    expect(aiMaterialsRequestSchema.safeParse({ ...request, image: "data:image/svg+xml;base64,PHN2Zz4=" }).success).toBe(false);
    expect(aiMaterialsRequestSchema.safeParse({ ...request, prompt: " " }).success).toBe(false);
  });

  it("puts the request, product and slot keys in the prompt text", () => {
    const text = buildMaterialsUserText(aiMaterialsRequestSchema.parse({ ...request, onlyKeys: ["0:Body"] }));
    expect(text).toContain("Request: Make this tap silver stainless steel with reflections");
    expect(text).toContain("Product name: Kitchen tap");
    expect(text).toContain("Only these slots may change: 0:Body");
    expect(text).toContain('"key": "1:Aerator"');
  });
});
