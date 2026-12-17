"use client";

import { Camera, MessagesSquare, Move3d, Palette, Sun, X, type LucideIcon } from "lucide-react";

import { Tooltip } from "@/components/ui/tooltip";
import type { EditorToolId } from "@/lib/editor/bridge";
import { cn } from "@/lib/utils";
import { InfoTip } from "./controls";
import { useEditorApi, useScene } from "./editor-context";
import { AiChatPanel } from "./panels/ai-chat-panel";
import { CameraPanel } from "./panels/camera-panel";
import { MaterialsPanel } from "./panels/materials-panel";
import { ScenePanel } from "./panels/scene-panel";
import { TransformPanel } from "./panels/transform-panel";

interface Tool {
  id: EditorToolId;
  /** Short label in the rail. */
  label: string;
  /** Heading at the top of the panel. */
  title: string;
  /** One sentence, shown in the heading's (i) tooltip. */
  info: string;
  icon: LucideIcon;
  shortcut: string;
  panel: () => React.ReactNode;
  /** The panel manages its own scrolling (e.g. a chat with a pinned input). */
  fill?: boolean;
}

export const TOOLS: readonly Tool[] = [
  {
    id: "ai",
    label: "Assistant",
    title: "Assistant",
    info: "Ask for any change in plain words: materials, reflections, background, lights, camera, size or visibility. Every change can be undone.",
    icon: MessagesSquare,
    shortcut: "1",
    panel: () => <AiChatPanel />,
    fill: true,
  },
  {
    id: "materials",
    label: "Materials",
    title: "Materials",
    info: "The colour and finish of each part. Click a part on the model to select it. Changes are included in the AR model; your original file is never modified.",
    icon: Palette,
    shortcut: "2",
    panel: () => <MaterialsPanel />,
  },
  {
    id: "scene",
    label: "Scene",
    title: "Scene",
    info: "Reflections, lights, background and saved looks. These shape the web viewer; in AR the phone lights the product from the real room.",
    icon: Sun,
    shortcut: "3",
    panel: () => <ScenePanel />,
    fill: true,
  },
  {
    id: "camera",
    label: "Camera",
    title: "Camera",
    info: "The angle and lens the product opens with, for you and your customers.",
    icon: Camera,
    shortcut: "4",
    panel: () => <CameraPanel />,
  },
  {
    id: "model",
    label: "Model",
    title: "Model",
    info: "Real-world size and placement. AR shows the product at exactly this size.",
    icon: Move3d,
    shortcut: "5",
    panel: () => <TransformPanel />,
  },
];

/** Vertical tool rail on the dark frame (desktop). */
export function ToolRail() {
  const { bridge } = useEditorApi();
  const activeTool = useScene((state) => state.activeTool);

  return (
    <nav
      aria-label="Editor tools"
      className="hidden w-[5.75rem] shrink-0 flex-col items-center gap-1.5 bg-studio px-2.5 pt-3 lg:flex"
    >
      {TOOLS.map(({ id, label, icon: Icon, shortcut }) => {
        const selected = id === activeTool;
        return (
          <Tooltip key={id} content={label} shortcut={shortcut} side="right">
            <button
              type="button"
              aria-pressed={selected}
              aria-controls="editor-panel"
              onClick={() => bridge.getState().setActiveTool(id)}
              className={cn(
                "group flex w-full flex-col items-center gap-1.5 rounded-xl py-3 text-[0.8125rem] font-medium outline-none transition-colors focus-visible:ring-2 focus-visible:ring-brand",
                selected ? "bg-studio-hover text-white" : "text-studio-muted hover:bg-studio-raised hover:text-studio-foreground",
              )}
            >
              <Icon className="size-[1.375rem]" strokeWidth={selected ? 2 : 1.75} aria-hidden />
              {label}
            </button>
          </Tooltip>
        );
      })}
    </nav>
  );
}

/** Bottom tool bar on the dark frame (phones and tablets). Tapping the open tool closes its sheet. */
export function MobileToolBar() {
  const { bridge } = useEditorApi();
  const activeTool = useScene((state) => state.activeTool);

  return (
    <nav aria-label="Editor tools" className="flex shrink-0 justify-around bg-studio px-1 pt-1 pb-[max(0.25rem,env(safe-area-inset-bottom))] lg:hidden">
      {TOOLS.map(({ id, label, icon: Icon }) => {
        const selected = id === activeTool;
        return (
          <button
            key={id}
            type="button"
            aria-pressed={selected}
            aria-controls="editor-panel"
            onClick={() => bridge.getState().setActiveTool(selected ? null : id)}
            className={cn(
              "flex min-h-14 min-w-16 flex-col items-center justify-center gap-1 rounded-lg px-2 text-xs font-medium outline-none transition-colors focus-visible:ring-2 focus-visible:ring-brand",
              selected ? "bg-studio-hover text-white" : "text-studio-muted",
            )}
          >
            <Icon className="size-5" strokeWidth={selected ? 2 : 1.75} aria-hidden />
            {label}
          </button>
        );
      })}
    </nav>
  );
}

/** The light panel that shows the active tool. Only the active panel is mounted. */
export function ToolPanel() {
  const { bridge } = useEditorApi();
  const activeTool = useScene((state) => state.activeTool);
  const active = TOOLS.find((tool) => tool.id === activeTool);
  if (!active) return null;

  return (
    <aside
      id="editor-panel"
      aria-label={active.title}
      className="flex max-h-[55dvh] min-h-0 w-full shrink-0 flex-col border-t bg-background lg:max-h-none lg:w-[22.5rem] lg:border-t-0 lg:border-l xl:w-[24rem]"
    >
      <header className="flex h-14 shrink-0 items-center justify-between gap-3 border-b px-5">
        <h2 className="flex items-center gap-1.5 text-[0.9375rem] font-semibold tracking-[-0.01em]">
          {active.title}
          <InfoTip text={active.info} />
        </h2>
        <button
          type="button"
          onClick={() => bridge.getState().setActiveTool(null)}
          aria-label="Close panel"
          className="-mr-1.5 flex size-8 items-center justify-center rounded-md text-muted-foreground transition-colors hover:bg-muted hover:text-foreground lg:hidden"
        >
          <X className="size-4" aria-hidden />
        </button>
      </header>
      {active.fill ? (
        <div className="flex min-h-0 flex-1 flex-col">{active.panel()}</div>
      ) : (
        <div className="editor-scroll min-h-0 flex-1 overflow-y-auto">{active.panel()}</div>
      )}
    </aside>
  );
}
