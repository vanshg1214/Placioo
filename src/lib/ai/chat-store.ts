import { Box3, Vector3 } from "three";
import { createStore, type StoreApi } from "zustand/vanilla";

import type { SceneBridge } from "@/lib/editor/bridge";
import { sizeOf, transformedBounds } from "@/lib/editor/geometry";
import { effectiveValue, type MaterialEntry, type MaterialSnapshot } from "@/lib/editor/materials";
import type { MaterialOverride } from "@/lib/editor/schema";
import type { EditorStore } from "@/lib/editor/store";
import {
  AI_MATERIALS_ENDPOINT,
  applyAiMaterials,
  MAX_HISTORY,
  type AiMaterialChange,
  type AiMaterialSlot,
  type AiMaterialsRequest,
  type AiMaterialsResponse,
} from "./materials";
import { describeScene, describeSceneChanges, type AiSceneChanges } from "./editor-actions";
import { estimateWaitMs, recordWaitMs } from "./wait-estimate";

/**
 * The AI materials chat. Lives outside React (one store per product) so a
 * request keeps running, and the conversation stays, while the user switches
 * editor tabs.
 */

export interface ChatMessage {
  id: string;
  role: "user" | "assistant";
  text: string;
  /** Assistant only. */
  changes?: AiMaterialChange[];
  environment?: AiMaterialsResponse["environment"];
  /** Assistant only: everything else it changed (background, lights, camera, size...). */
  scene?: AiSceneChanges | null;
  /** Short labels for `scene`, ready to show. */
  sceneLabels?: string[];
  /** Small viewport snapshots before and after the change, for the comparison in the chat. */
  beforeImage?: string;
  afterImage?: string;
  warnings?: string[];
  error?: boolean;
  /** Editor revision right after this answer was applied (Undo is offered while it's current). */
  revision?: number;
  undone?: boolean;
  durationMs?: number;
}

export interface ChatState {
  messages: ChatMessage[];
  pending: PendingJob | null;
  remaining: number | null;
}

export interface PendingJob {
  startedAt: number;
  estimateMs: number;
  /** What was asked, shown while the assistant works. */
  prompt: string;
  /** A small snapshot of the model when the request was sent. */
  preview: string | null;
}

/** Size of the snapshots kept in the chat (long side, px). */
const SNAPSHOT_PX = 480;
/** After the viewport's "working" effect ends: time for a camera move to finish before the "after" snapshot. */
const SETTLE_MS = 700;
/** Give up waiting for the viewport after this long (e.g. a hidden tab doesn't render). */
const SETTLE_TIMEOUT_MS = 6000;

/** Resolves once the viewport is back at rest after an AI job, then a little longer for the camera. */
function whenViewportSettled(bridge: SceneBridge): Promise<void> {
  return new Promise((resolve) => {
    const done = () => {
      unsubscribe();
      window.clearTimeout(timeout);
      window.setTimeout(resolve, SETTLE_MS);
    };
    const timeout = window.setTimeout(done, SETTLE_TIMEOUT_MS);
    const unsubscribe = bridge.subscribe((state) => {
      if (state.aiIdle && !state.aiJob) done();
    });
    if (bridge.getState().aiIdle && !bridge.getState().aiJob) done();
  });
}

export interface ChatDeps {
  bridge: SceneBridge;
  editor: EditorStore;
  projectId: string;
  productId: string;
  productName?: string;
  /** Limit changes to one material slot. */
  onlyKey?: string;
}

export interface ChatStore extends StoreApi<ChatState> {
  send: (text: string, deps: ChatDeps) => Promise<void>;
  undo: (messageId: string, deps: Pick<ChatDeps, "editor">) => void;
  clear: () => void;
}

/** What the editor tells the AI about one material: names, part sizes and current values. */
export function describeSlot(entry: MaterialEntry, override: MaterialOverride | undefined): AiMaterialSlot {
  const box = new Box3();
  for (const mesh of entry.meshes) box.expandByObject(mesh);
  const size = box.isEmpty() ? new Vector3() : box.getSize(new Vector3());
  const value = <P extends keyof MaterialOverride>(prop: P) => effectiveValue(entry, override, prop);
  return {
    key: entry.key,
    name: entry.name.slice(0, 200),
    parts: [...new Set(entry.meshes.map((mesh) => mesh.name).filter(Boolean))].slice(0, 12).map((n) => n.slice(0, 120)),
    size: [size.x, size.y, size.z],
    hasTexture: entry.hasTexture,
    current: {
      baseColor: value("baseColor"),
      roughness: value("roughness"),
      metalness: value("metalness"),
      emissive: value("emissive"),
      emissiveIntensity: value("emissiveIntensity"),
      opacity: value("opacity"),
    },
  };
}

/** The conversation as the AI sees it: replies include what was changed. */
export function chatHistory(messages: readonly ChatMessage[]): NonNullable<AiMaterialsRequest["history"]> {
  return messages
    .filter((message) => !message.error)
    .map((message) => {
      if (message.role === "user") return { role: "user" as const, text: message.text.slice(0, 1200) };
      const changes = [
        ...(message.changes ?? []).map((change) => `${change.name}: ${change.note}`),
        ...(message.sceneLabels ?? []),
      ].join("; ");
      const note = message.undone ? " (the user undid this)" : "";
      return { role: "assistant" as const, text: `${message.text}${changes ? ` [Changed ${changes}]` : ""}${note}`.slice(0, 1200) };
    })
    .slice(-MAX_HISTORY);
}

let counter = 0;
const nextId = () => `m${Date.now().toString(36)}${(counter++).toString(36)}`;

export function createChatStore(): ChatStore {
  const store = createStore<ChatState>()(() => ({ messages: [], pending: null, remaining: null }));
  const push = (message: Omit<ChatMessage, "id">) =>
    store.setState((state) => ({ messages: [...state.messages, { id: nextId(), ...message }] }));

  async function send(text: string, deps: ChatDeps) {
    const prompt = text.trim();
    if (!prompt || store.getState().pending) return;

    const history = chatHistory(store.getState().messages);
    push({ role: "user", text: prompt });

    const { entries, capture } = deps.bridge.getState();
    const image = capture?.(1024);
    if (!image || entries.length === 0) {
      push({ role: "assistant", text: "I couldn't see the model yet. Wait for it to finish loading, then try again.", error: true });
      return;
    }

    const config = deps.editor.getState().config;
    const overrides = config.materials;
    const environment = config.environment;
    const { nativeBounds } = deps.bridge.getState();
    const preview = capture?.(SNAPSHOT_PX) ?? null;
    const body: AiMaterialsRequest = {
      projectId: deps.projectId,
      productId: deps.productId,
      productName: deps.productName,
      prompt,
      image,
      materials: entries.map((entry) => describeSlot(entry, overrides[entry.key])),
      onlyKeys: deps.onlyKey ? [deps.onlyKey] : undefined,
      environment: { preset: environment.preset, intensity: environment.intensity },
      scene: describeScene(config, nativeBounds ? sizeOf(transformedBounds(nativeBounds, config.transform)) : null),
      history: history.length ? history : undefined,
    };

    const job: PendingJob = { startedAt: Date.now(), estimateMs: estimateWaitMs(), prompt, preview };
    store.setState({ pending: job });
    deps.bridge.getState().setAiJob({ startedAt: job.startedAt, estimateMs: job.estimateMs });

    try {
      const response = await fetch(AI_MATERIALS_ENDPOINT, {
        method: "POST",
        headers: { "Content-Type": "application/json" },
        body: JSON.stringify(body),
      });
      const data = (await response.json().catch(() => null)) as
        | (AiMaterialsResponse & { error?: undefined })
        | { error: { message: string } }
        | null;

      if (!response.ok || !data || data.error) {
        push({ role: "assistant", text: data?.error?.message ?? "The AI request failed. Please try again.", error: true });
        return;
      }

      const durationMs = Date.now() - job.startedAt;
      recordWaitMs(durationMs);

      let revision: number | undefined;
      const scene = data.scene ?? null;
      if (data.changes.length > 0 || data.environment || scene) {
        // The model may have changed while the AI was thinking: originals come from the live scene.
        const originals = new Map<string, MaterialSnapshot>(
          deps.bridge.getState().entries.map((entry) => [entry.key, entry.original]),
        );
        deps.editor
          .getState()
          .update((draft) => applyAiMaterials(draft, { ...data, scene }, originals, deps.bridge.getState().nativeBounds));
        revision = deps.editor.getState().revision;
        if (scene?.cameraView) deps.bridge.getState().setView?.(scene.cameraView);
      }

      const names = new Map(deps.bridge.getState().entries.map((entry) => [entry.key, entry.name]));
      const id = nextId();
      store.setState((state) => ({
        messages: [
          ...state.messages,
          {
            id,
            role: "assistant",
            text: data.summary,
            changes: data.changes,
            environment: data.environment,
            scene,
            sceneLabels: describeSceneChanges(scene, names),
            warnings: data.warnings,
            revision,
            durationMs,
            beforeImage: revision !== undefined ? (preview ?? undefined) : undefined,
          },
        ],
      }));
      if (revision !== undefined && preview) {
        // `finally` below ends the job first; the snapshot waits for the viewport to come to rest.
        void Promise.resolve()
          .then(() => whenViewportSettled(deps.bridge))
          .then(() => {
            const after = deps.bridge.getState().capture?.(SNAPSHOT_PX);
            if (after) {
              store.setState((state) => ({
                messages: state.messages.map((m) => (m.id === id ? { ...m, afterImage: after } : m)),
              }));
            }
          });
      }
      if (data.remaining !== null) store.setState({ remaining: data.remaining });
    } catch {
      push({ role: "assistant", text: "Couldn't reach the server. Check your connection and try again.", error: true });
    } finally {
      store.setState({ pending: null });
      deps.bridge.getState().setAiJob(null);
    }
  }

  function undo(messageId: string, deps: Pick<ChatDeps, "editor">) {
    const message = store.getState().messages.find((m) => m.id === messageId);
    if (!message || message.revision === undefined || message.revision !== deps.editor.getState().revision) return;
    deps.editor.getState().undo();
    store.setState((state) => ({
      messages: state.messages.map((m) => (m.id === messageId ? { ...m, undone: true } : m)),
    }));
  }

  return Object.assign(store, {
    send,
    undo,
    clear: () => store.setState({ messages: [] }),
  });
}

const stores = new Map<string, ChatStore>();

/** One chat per product for the lifetime of the page. */
export function chatStoreFor(productId: string): ChatStore {
  let store = stores.get(productId);
  if (!store) {
    store = createChatStore();
    stores.set(productId, store);
  }
  return store;
}
