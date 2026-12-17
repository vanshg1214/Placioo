"use client";

import { useCallback, useEffect, useRef, useState } from "react";
import { toast } from "sonner";

import { getBackend } from "@/lib/data";
import { createAutosaver, type Autosaver, type SaveStatus } from "@/lib/editor/autosave";
import { createSceneBridge } from "@/lib/editor/bridge";
import type { EditorConfig } from "@/lib/editor/schema";
import { createEditorStore } from "@/lib/editor/store";
import { getErrorMessage } from "@/lib/errors";
import { TooltipProvider } from "@/components/ui/tooltip";
import { AiPromptBar } from "./ai-prompt-bar";
import { EditorProvider } from "./editor-context";
import { MobileToolBar, ToolPanel, ToolRail, TOOLS } from "./editor-sidebar";
import { EditorToolbar } from "./editor-toolbar";
import { ShortcutsDialog } from "./shortcuts-dialog";
import { ViewportOverlays } from "./viewport-overlays";
import { EditorCanvas } from "./viewport/editor-canvas";

interface EditorWorkspaceProps {
  projectId: string;
  productId: string;
  projectName: string | null;
  productName: string;
  /** Triangle count of the stored model, shown in the viewport readout. */
  triangles: number | null;
  modelUrl: string;
  initialConfig: EditorConfig;
  backHref: string;
}

/** True while the user is typing in a field, where Ctrl+Z should undo text, not the scene. */
function isTextEntry(target: EventTarget | null): boolean {
  if (!(target instanceof HTMLElement)) return false;
  return target.isContentEditable || target instanceof HTMLTextAreaElement || (target instanceof HTMLInputElement && !["range", "color", "checkbox"].includes(target.type));
}

/**
 * The editor proper. Mounted only after the product, model URL and saved state
 * have loaded, so its store starts from exactly what was saved.
 */
export function EditorWorkspace({
  projectId,
  productId,
  projectName,
  productName,
  triangles,
  modelUrl,
  initialConfig,
  backHref,
}: EditorWorkspaceProps) {
  // One store per open editor, created once.
  const [{ store, bridge }] = useState(() => ({
    store: createEditorStore(initialConfig),
    bridge: createSceneBridge(),
  }));

  const [status, setStatus] = useState<SaveStatus>("saved");
  const [shortcutsOpen, setShortcutsOpen] = useState(false);

  // Small screens open on the model alone; tools slide up from the bottom bar when picked.
  useEffect(() => {
    if (window.matchMedia("(max-width: 1023px)").matches) bridge.getState().setActiveTool(null);
  }, [bridge]);
  const autosaver = useRef<Autosaver | null>(null);
  const reportedError = useRef(false);

  useEffect(() => {
    const instance = createAutosaver({
      store,
      save: (config) => getBackend().appearances.save(productId, config),
      onStatus: (next, error) => {
        setStatus(next);
        if (next === "error" && !reportedError.current) {
          reportedError.current = true; // one toast per outage, not one per retry
          toast.error(`Couldn't save your changes. ${getErrorMessage(error)}`);
        }
        if (next === "saved") reportedError.current = false;
      },
    });
    autosaver.current = instance;

    // Leaving the editor: save whatever is pending, then stop.
    return () => {
      void instance.flush().catch(() => undefined).finally(() => instance.dispose());
    };
  }, [store, productId]);

  // Warn before closing the tab with unsaved edits.
  useEffect(() => {
    const handler = (event: BeforeUnloadEvent) => {
      const { revision, savedRevision } = store.getState();
      if (revision !== savedRevision) event.preventDefault();
    };
    window.addEventListener("beforeunload", handler);
    return () => window.removeEventListener("beforeunload", handler);
  }, [store]);

  // Keyboard shortcuts: undo, redo, save, plus single keys for tools and the viewport.
  useEffect(() => {
    const handler = (event: KeyboardEvent) => {
      const mod = event.ctrlKey || event.metaKey;
      const key = event.key.toLowerCase();

      if (mod) {
        if (key === "s") {
          event.preventDefault();
          void autosaver.current?.flush().catch(() => undefined);
        } else if (!isTextEntry(event.target) && key === "z") {
          event.preventDefault();
          if (event.shiftKey) store.getState().redo();
          else store.getState().undo();
        } else if (!isTextEntry(event.target) && key === "y") {
          event.preventDefault();
          store.getState().redo();
        }
        return;
      }

      if (event.altKey || isTextEntry(event.target) || document.querySelector("[role=dialog],[role=menu]")) return;
      const scene = bridge.getState();
      const tool = TOOLS.find((item) => item.shortcut === event.key);
      if (tool) {
        scene.setActiveTool(tool.id);
      } else if (key === "f") {
        scene.setView?.("three-quarter");
      } else if (key === "g") {
        store.getState().update((draft) => void (draft.view.grid = !draft.view.grid));
      } else if (event.key === "/") {
        event.preventDefault();
        const input = document.getElementById(scene.activeTool === "ai" ? "ai-chat-input" : "ai-prompt-input");
        input?.focus();
      } else if (event.key === "?") {
        setShortcutsOpen(true);
      } else if (key === "escape") {
        scene.selectMaterial(null);
      } else {
        return;
      }
      event.preventDefault();
    };
    window.addEventListener("keydown", handler);
    return () => window.removeEventListener("keydown", handler);
  }, [store, bridge]);

  // The editor covers the page; stop the page behind it from scrolling.
  useEffect(() => {
    const previous = document.body.style.overflow;
    document.body.style.overflow = "hidden";
    return () => {
      document.body.style.overflow = previous;
    };
  }, []);

  const retry = useCallback(() => void autosaver.current?.flush().catch(() => undefined), []);

  return (
    <EditorProvider value={{ store, bridge, productId, projectId, productName }}>
      <TooltipProvider>
        <div className="fixed inset-0 z-50 flex flex-col bg-studio">
          <EditorToolbar
            projectName={projectName}
            productName={productName}
            backHref={backHref}
            status={status}
            onRetrySave={retry}
            onShowShortcuts={() => setShortcutsOpen(true)}
          />

          <div className="flex min-h-0 flex-1">
            <ToolRail />
            {/* The light work area sits inside the dark frame: viewport first, the active tool's panel beside it (below it on small screens). */}
            <div className="flex min-h-0 min-w-0 flex-1 flex-col overflow-hidden lg:flex-row lg:rounded-tl-xl">
              <main className="relative min-h-[38dvh] min-w-0 flex-1 overflow-hidden bg-viewport" aria-label="3D viewport">
                <EditorCanvas modelUrl={modelUrl} />
                <ViewportOverlays triangles={triangles} onShowShortcuts={() => setShortcutsOpen(true)} />
                <AiPromptBar />
              </main>
              <ToolPanel />
            </div>
          </div>

          <MobileToolBar />
        </div>
        <ShortcutsDialog open={shortcutsOpen} onOpenChange={setShortcutsOpen} />
      </TooltipProvider>
    </EditorProvider>
  );
}
