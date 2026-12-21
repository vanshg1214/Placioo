"use client";

import { Loader2, Move, RotateCw, X } from "lucide-react";
import { useCallback, useEffect, useRef, useState } from "react";
import { createPortal, flushSync } from "react-dom";

import { useDevice } from "@/hooks/use-device";
import { FLOOR_HINTS } from "@/lib/ar/floor-finder";
import type { FloorArSession, FloorArStatus } from "@/lib/ar/floor-session";

type FloorArModule = typeof import("@/lib/ar/floor-session");

export type FloorArResult = "started" | "denied" | "failed";

/**
 * Our own AR for Android (see lib/ar/floor-session). `start` is null while it is
 * loading or when this phone can't run it: use the viewer's AR instead then.
 * Render `screen` somewhere on the page; it stays empty until AR starts.
 */
export function useFloorAr({ modelUrl, resizable, enabled }: { modelUrl: string; resizable: boolean; enabled: boolean }) {
  const device = useDevice();
  const wanted = enabled && device?.platform === "android" && !device.inAppBrowser && device.secureContext;
  const [module, setModule] = useState<FloorArModule | null>(null);
  const [status, setStatus] = useState<FloorArStatus | null>(null);
  const [modelFailed, setModelFailed] = useState(false);
  const session = useRef<FloorArSession | null>(null);
  const overlay = useRef<HTMLDivElement>(null);

  // Loaded ahead of the tap: AR has to start in the same moment as the tap itself.
  useEffect(() => {
    if (!wanted) return;
    let cancelled = false;
    import("@/lib/ar/floor-session")
      .then(async (loaded) => {
        if ((await loaded.supportsFloorAr()) && !cancelled) setModule(loaded);
      })
      .catch(() => undefined);
    return () => {
      cancelled = true;
    };
  }, [wanted]);

  useEffect(() => () => session.current?.end(), []);

  const start = useCallback(async (): Promise<FloorArResult> => {
    if (!module) return "failed";
    setModelFailed(false);
    flushSync(() => setStatus({ phase: "loading" })); // the overlay must exist before AR starts
    try {
      session.current = await module.startFloorAr({
        modelUrl,
        resizable,
        overlay: overlay.current!,
        onStatus: setStatus,
        onEnd: (reason) => {
          session.current = null;
          setStatus(null);
          if (reason === "failed") setModelFailed(true);
        },
      });
      return "started";
    } catch (error) {
      console.warn("AR couldn't start", error);
      setStatus(null);
      return error instanceof DOMException && error.name === "NotAllowedError" ? "denied" : "failed";
    }
  }, [module, modelUrl, resizable]);

  const screen = status
    ? createPortal(<FloorArScreen ref={overlay} status={status} resizable={resizable} session={session} />, document.body)
    : null;
  return { start: wanted && module ? start : null, screen, modelFailed, dismissFailure: () => setModelFailed(false) };
}

const pill = "flex h-12 items-center justify-center gap-2 rounded-full px-5 text-[0.9375rem] font-semibold outline-none focus-visible:ring-4 focus-visible:ring-white/60";

function FloorArScreen({
  ref,
  status,
  resizable,
  session,
}: {
  ref: React.Ref<HTMLDivElement>;
  status: FloorArStatus;
  resizable: boolean;
  session: React.RefObject<FloorArSession | null>;
}) {
  const ready = status.phase === "finding" && status.floor === "ready";
  const hint =
    status.phase === "loading"
      ? "Loading the product. Point your phone at the floor and move it slowly"
      : status.phase === "finding"
        ? FLOOR_HINTS[status.floor]
        : status.tracking
          ? resizable
            ? "Walk around it, or pinch to resize"
            : "Walk around it to see every side"
          : "Lost track of the room. Point back at the floor for a moment";

  return (
    <div ref={ref} className="fixed inset-0 z-[100] flex touch-none flex-col justify-between p-4 pt-[max(1rem,env(safe-area-inset-top))] pb-[max(1.5rem,env(safe-area-inset-bottom))] text-white select-none">
      <div className="flex items-start justify-between gap-3">
        <p role="status" className="flex items-center gap-2 rounded-2xl bg-black/65 px-4 py-2.5 text-sm leading-snug font-medium">
          {status.phase === "loading" && <Loader2 className="size-4 shrink-0 animate-spin" aria-hidden />}
          {hint}
        </p>
        <button type="button" onClick={() => session.current?.end()} aria-label="Close AR" className="flex size-11 shrink-0 items-center justify-center rounded-full bg-black/65 outline-none focus-visible:ring-4 focus-visible:ring-white/60">
          <X className="size-5" aria-hidden />
        </button>
      </div>

      <div className="flex justify-center gap-3">
        {status.phase === "placed" ? (
          <>
            <button type="button" onClick={() => session.current?.move()} className={`${pill} bg-black/65`}>
              <Move className="size-4" aria-hidden /> Move
            </button>
            <button type="button" onClick={() => session.current?.turn(45)} className={`${pill} bg-black/65`}>
              <RotateCw className="size-4" aria-hidden /> Turn
            </button>
          </>
        ) : (
          <button type="button" disabled={!ready} onClick={() => session.current?.place()} className={`${pill} bg-white px-8 text-black disabled:bg-white/35 disabled:text-black/60`}>
            Place here
          </button>
        )}
      </div>
    </div>
  );
}
