"use client";

import { Canvas } from "@react-three/fiber";
import { Loader2, TriangleAlert } from "lucide-react";
import { Suspense } from "react";

import { Button } from "@/components/ui/button";
import { ErrorBoundary } from "@/components/ui/error-boundary";
import { cn } from "@/lib/utils";
import { useEditor, useScene } from "../editor-context";
import { AiStage } from "./ai-stage";
import { CameraRig } from "./camera-rig";
import { EnvironmentLayer } from "./environment-layer";
import { Ground } from "./ground";
import { Model } from "./model";
import { RenderSettings } from "./render-settings";
import { SceneLights } from "./scene-lights";
import { ViewportCapture } from "./viewport-capture";

/** Light checkerboard shown behind the canvas when the background is transparent. */
const CHECKER =
  "bg-[length:20px_20px] bg-[linear-gradient(45deg,#e6e6e9_25%,transparent_25%,transparent_75%,#e6e6e9_75%),linear-gradient(45deg,#e6e6e9_25%,#f7f7f8_25%,#f7f7f8_75%,#e6e6e9_75%)] bg-[position:0_0,10px_10px]";

export function EditorCanvas({ modelUrl }: { modelUrl: string }) {
  const fov = useEditor((state) => state.config.camera.fov);
  const background = useEditor((state) => state.config.background);
  const ready = useScene((state) => state.ready);

  const sceneBackground = background.mode === "color" ? background.color : undefined;

  return (
    <div className={cn("relative size-full overflow-hidden", background.mode === "transparent" && CHECKER)}>
      <ErrorBoundary
        fallback={(error, reset) => (
          <div className="absolute inset-0 flex flex-col items-center justify-center gap-3 bg-viewport p-8 text-center">
            <TriangleAlert className="size-8 text-warning" aria-hidden />
            <p className="max-w-sm text-sm text-muted-foreground">
              The 3D model couldn&apos;t be loaded into the editor. {error.message ? `(${error.message})` : ""}
            </p>
            <Button variant="outline" onClick={reset}>
              Try again
            </Button>
          </div>
        )}
      >
        <Canvas
          // Render only when something changes: idle editors use no GPU.
          frameloop="demand"
          shadows
          dpr={[1, 2]}
          camera={{ fov, near: 0.01, far: 500, position: [2, 1.5, 3] }}
          gl={{ antialias: true, powerPreference: "high-performance" }}
          aria-label="3D editor viewport"
        >
          {sceneBackground && <color attach="background" args={[sceneBackground]} />}
          <RenderSettings />
          <EnvironmentLayer />
          <SceneLights />
          <AiStage>
            <Suspense fallback={null}>
              <Model url={modelUrl} />
            </Suspense>
          </AiStage>
          <Ground />
          <CameraRig />
          <ViewportCapture />
        </Canvas>
      </ErrorBoundary>

      {!ready && (
        <div className="pointer-events-none absolute inset-0 flex items-center justify-center bg-viewport/70" role="status">
          <Loader2 className="size-6 animate-spin text-[#8b8b94]" aria-hidden />
          <span className="sr-only">Loading 3D model</span>
        </div>
      )}
    </div>
  );
}
