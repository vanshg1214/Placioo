"use client";

import { useEditor, useScene } from "../editor-context";
import { sizeOf } from "@/lib/editor/geometry";

/** Renders the configured lights. Disabled lights are skipped entirely (no shader cost). */
export function SceneLights() {
  const lights = useEditor((state) => state.config.lights);
  const scale = useEditor((state) => state.config.transform.scale);
  const nativeBounds = useScene((state) => state.nativeBounds);

  // Size the shadow camera to the model so shadows stay sharp for both a ring and a sofa.
  const radius = Math.max(0.25, nativeBounds ? (Math.hypot(...sizeOf(nativeBounds)) / 2) * scale : 1);
  const extent = radius * 2.5;

  return (
    <>
      {lights
        .filter((light) => light.enabled)
        .map((light) => {
          switch (light.type) {
            case "ambient":
              return <ambientLight key={light.id} color={light.color} intensity={light.intensity} />;
            case "hemisphere":
              return (
                <hemisphereLight key={light.id} color={light.color} groundColor={light.groundColor} intensity={light.intensity} />
              );
            case "directional":
              return (
                <directionalLight
                  key={light.id}
                  color={light.color}
                  intensity={light.intensity}
                  position={light.position}
                  castShadow={light.castShadow}
                  shadow-mapSize={[2048, 2048]}
                  shadow-bias={-0.0004}
                  shadow-normalBias={0.02}
                  shadow-camera-left={-extent}
                  shadow-camera-right={extent}
                  shadow-camera-top={extent}
                  shadow-camera-bottom={-extent}
                  shadow-camera-near={0.01}
                  shadow-camera-far={Math.max(20, extent * 8)}
                />
              );
            case "point":
              return (
                <pointLight
                  key={light.id}
                  color={light.color}
                  intensity={light.intensity}
                  position={light.position}
                  castShadow={false}
                />
              );
          }
        })}
    </>
  );
}
