import { createStore, type StoreApi } from "zustand/vanilla";

import type { Bounds, CameraView } from "./geometry";
import type { MaterialEntry } from "./materials";

/**
 * Shared state between the 3D canvas and the side panels.
 *
 * The canvas owns the loaded model (materials, bounds). Panels live outside
 * the canvas and need that information, plus a few commands only the canvas
 * can run (e.g. "frame the model"). This small store is the only channel
 * between the two, so neither side imports the other.
 */
export interface SceneBridgeState {
  /** True once the model has loaded and its materials are listed. */
  ready: boolean;
  /** Editable materials of the loaded model. */
  entries: MaterialEntry[];
  /** Bounds of the model before the editor's transform. */
  nativeBounds: Bounds | null;
  /** Set by the canvas; moves the camera to a named view of the whole model. */
  setView: ((view: CameraView) => void) | null;
  /** Material currently selected in the panel (highlighted in the viewport). */
  selectedMaterialKey: string | null;
  /** Set by the canvas; renders the current view and returns it as a JPEG data URL (for AI). */
  capture: ((maxSize?: number) => string | null) | null;
  /** An AI request in progress: the viewport animates the model until it is cleared. */
  aiJob: AiJob | null;
  /** False from the start of an AI job until the viewport's "working" effect has fully faded and the model is back at rest. */
  aiIdle: boolean;
  /** The tool open in the side panel; null when the panel is closed (small screens). */
  activeTool: EditorToolId | null;

  setScene: (scene: { entries: MaterialEntry[]; nativeBounds: Bounds }) => void;
  clearScene: () => void;
  registerSetView: (fn: ((view: CameraView) => void) | null) => void;
  selectMaterial: (key: string | null) => void;
  registerCapture: (fn: ((maxSize?: number) => string | null) | null) => void;
  setAiJob: (job: AiJob | null) => void;
  setAiIdle: (idle: boolean) => void;
  setActiveTool: (tool: EditorToolId | null) => void;
}

export type EditorToolId = "ai" | "materials" | "scene" | "camera" | "model";

export interface AiJob {
  startedAt: number;
  /** Expected duration, for the countdown. */
  estimateMs: number;
}

export type SceneBridge = StoreApi<SceneBridgeState>;

export function createSceneBridge(): SceneBridge {
  return createStore<SceneBridgeState>()((set) => ({
    ready: false,
    entries: [],
    nativeBounds: null,
    setView: null,
    selectedMaterialKey: null,
    capture: null,
    aiJob: null,
    aiIdle: true,
    activeTool: "materials",

    setScene: ({ entries, nativeBounds }) => set({ ready: true, entries, nativeBounds }),
    clearScene: () => set({ ready: false, entries: [], nativeBounds: null, selectedMaterialKey: null }),
    registerSetView: (fn) => set({ setView: fn }),
    selectMaterial: (key) => set({ selectedMaterialKey: key }),
    registerCapture: (fn) => set({ capture: fn }),
    setAiJob: (job) => set(job ? { aiJob: job, aiIdle: false } : { aiJob: null }),
    setAiIdle: (idle) => set({ aiIdle: idle }),
    setActiveTool: (tool) => set({ activeTool: tool }),
  }));
}
