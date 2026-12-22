"use client";

import { useCallback, useEffect, useState } from "react";

import { useDevice } from "@/hooks/use-device";
import type { LaunchResult } from "@/lib/ar/floor-ui";

type FloorArModules = [typeof import("@/lib/ar/floor-session"), typeof import("@/lib/ar/floor-ui")];

/**
 * Our own AR for Android (see lib/ar/floor-session). `start` is null while it is
 * loading or when this phone can't run it: use the viewer's AR instead then.
 */
export function useFloorAr({ modelUrl, resizable, enabled }: { modelUrl: string; resizable: boolean; enabled: boolean }) {
  const device = useDevice();
  const wanted = enabled && device?.platform === "android" && !device.inAppBrowser && device.secureContext;
  const [modules, setModules] = useState<FloorArModules | null>(null);
  const [modelFailed, setModelFailed] = useState(false);

  // Loaded ahead of the tap: AR has to start in the same moment as the tap itself.
  useEffect(() => {
    if (!wanted) return;
    let cancelled = false;
    Promise.all([import("@/lib/ar/floor-session"), import("@/lib/ar/floor-ui")])
      .then(async (loaded) => {
        if ((await loaded[0].supportsFloorAr()) && !cancelled) setModules(loaded);
      })
      .catch(() => undefined);
    return () => {
      cancelled = true;
    };
  }, [wanted]);

  const start = useCallback((): Promise<LaunchResult> => {
    if (!modules) return Promise.resolve("failed");
    setModelFailed(false);
    return modules[1].launchFloorAr({ modelUrl, resizable, onEnd: (reason) => reason === "failed" && setModelFailed(true) });
  }, [modules, modelUrl, resizable]);

  return { start: wanted && modules ? start : null, modelFailed, dismissFailure: () => setModelFailed(false) };
}
