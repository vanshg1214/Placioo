"use client";

import { invalidate, useThree } from "@react-three/fiber";
import { useEffect } from "react";
import { ACESFilmicToneMapping, NeutralToneMapping, NoToneMapping, type ToneMapping } from "three";

import type { ToneMappingName } from "@/lib/editor/schema";
import { useEditor } from "../editor-context";

const TONE_MAPPING: Record<ToneMappingName, ToneMapping> = {
  // Khronos PBR Neutral: what <model-viewer> uses by default, so colours match the published page.
  neutral: NeutralToneMapping,
  aces: ACESFilmicToneMapping,
  none: NoToneMapping,
};

/** Applies tone mapping and exposure to the renderer. */
export function RenderSettings() {
  const gl = useThree((state) => state.gl);
  const { exposure, toneMapping } = useEditor((state) => state.config.render);

  useEffect(() => {
    // eslint-disable-next-line react-hooks/immutability -- three.js objects are imperative and owned by react-three-fiber; mutating them in effects is its documented pattern
    gl.toneMapping = TONE_MAPPING[toneMapping];
    gl.toneMappingExposure = exposure;
    invalidate();
  }, [gl, exposure, toneMapping]);

  return null;
}
