import { describe, expect, it } from "vitest";

import { chatHistory, type ChatMessage } from "@/lib/ai/chat-store";
import { buildMaterialsUserText } from "@/lib/ai/material-prompt";
import { aiMaterialsRequestSchema } from "@/lib/ai/materials";
import { DEFAULT_WAIT_MS, medianWaitMs, remainingLabel, waitProgress, waitStage } from "@/lib/ai/wait-estimate";

describe("wait estimate", () => {
  it("uses the default with no history and the median (plus headroom) after", () => {
    expect(medianWaitMs([])).toBe(DEFAULT_WAIT_MS);
    expect(medianWaitMs([7000, 8000, 60000])).toBe(9200);
    expect(medianWaitMs([7000, 9000])).toBe(9200);
  });

  it("stays within sensible bounds", () => {
    expect(medianWaitMs([500])).toBe(5000);
    expect(medianWaitMs([500000])).toBe(60000);
  });

  it("progress reaches 90% at the estimate and never claims 100%", () => {
    expect(waitProgress(0, 10000)).toBe(0);
    expect(waitProgress(5000, 10000)).toBeCloseTo(0.45);
    expect(waitProgress(10000, 10000)).toBeCloseTo(0.9);
    expect(waitProgress(600000, 10000)).toBeLessThan(0.99);
  });

  it("labels stages and time left", () => {
    expect(waitStage(0.05)).toBe("Looking at your model");
    expect(waitStage(0.95)).toBe("Applying changes");
    expect(remainingLabel(2000, 10000)).toBe("About 8 seconds left");
    expect(remainingLabel(12000, 10000)).toBe("Almost done…");
  });
});

describe("chat history", () => {
  const messages: ChatMessage[] = [
    { id: "1", role: "user", text: "Make it stainless steel" },
    {
      id: "2",
      role: "assistant",
      text: "Made the body polished steel.",
      changes: [{ key: "0:Body", name: "Body", note: "Polished stainless steel", override: {} }],
      undone: true,
    },
    { id: "3", role: "user", text: "Oops" },
    { id: "4", role: "assistant", text: "Couldn't reach the server.", error: true },
  ];

  it("includes what was changed, marks undone answers and skips errors", () => {
    expect(chatHistory(messages)).toEqual([
      { role: "user", text: "Make it stainless steel" },
      { role: "assistant", text: "Made the body polished steel. [Changed Body: Polished stainless steel] (the user undid this)" },
      { role: "user", text: "Oops" },
    ]);
  });

  it("goes into the prompt before the new request", () => {
    const request = aiMaterialsRequestSchema.parse({
      projectId: "00000000-0000-4000-8000-000000000001",
      productId: "00000000-0000-4000-8000-000000000002",
      prompt: "a bit darker",
      image: "data:image/jpeg;base64,/9j/4AAQ",
      materials: [
        {
          key: "0:Body",
          name: "Body",
          parts: [],
          size: [0.1, 0.1, 0.1],
          hasTexture: false,
          current: { baseColor: "#cfccc6", roughness: 0.1, metalness: 1, emissive: "#000000", emissiveIntensity: 1, opacity: 1 },
        },
      ],
      environment: { preset: "city", intensity: 1 },
      history: chatHistory(messages),
    });
    const text = buildMaterialsUserText(request);
    expect(text.indexOf("User: Make it stainless steel")).toBeGreaterThanOrEqual(0);
    expect(text.indexOf("User: Make it stainless steel")).toBeLessThan(text.indexOf("Request: a bit darker"));
  });
});
