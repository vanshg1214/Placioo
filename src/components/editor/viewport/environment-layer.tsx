"use client";

import { Environment } from "@react-three/drei";
import { invalidate, useThree } from "@react-three/fiber";
import { Suspense, useEffect } from "react";
import { MathUtils, PMREMGenerator } from "three";
import { RoomEnvironment } from "three/examples/jsm/environments/RoomEnvironment.js";

import { ErrorBoundary } from "@/components/ui/error-boundary";
import { useEditor } from "../editor-context";

/**
 * Built-in studio reflections. Generated locally from three.js's RoomEnvironment,
 * so it works offline and needs no download. This is the same idea as
 * <model-viewer>'s default "neutral" environment.
 */
function NeutralEnvironment({ intensity, rotation }: { intensity: number; rotation: number }) {
  const gl = useThree((state) => state.gl);
  const scene = useThree((state) => state.scene);

  useEffect(() => {
    const generator = new PMREMGenerator(gl);
    const target = generator.fromScene(new RoomEnvironment(), 0.04);
    // eslint-disable-next-line react-hooks/immutability -- three.js objects are imperative and owned by react-three-fiber; mutating them in effects is its documented pattern
    scene.environment = target.texture;
    invalidate();
    return () => {
      // Only clear our own texture: when a preset HDRI takes over, it may already have set its own.
      if (scene.environment === target.texture) scene.environment = null;
      target.dispose();
      generator.dispose();
    };
  }, [gl, scene]);

  useEffect(() => {
    // eslint-disable-next-line react-hooks/immutability -- three.js objects are imperative and owned by react-three-fiber; mutating them in effects is its documented pattern
    scene.environmentIntensity = intensity;
    // eslint-disable-next-line react-hooks/immutability -- three.js objects are imperative and owned by react-three-fiber; mutating them in effects is its documented pattern
    scene.environmentRotation.y = MathUtils.degToRad(rotation);
    invalidate();
  }, [scene, intensity, rotation]);

  return null;
}

/** Image-based lighting and reflections, plus the optional visible backdrop. */
export function EnvironmentLayer() {
  const { preset, intensity, rotation } = useEditor((state) => state.config.environment);
  const backgroundMode = useEditor((state) => state.config.background.mode);

  if (preset === "neutral") return <NeutralEnvironment intensity={intensity} rotation={rotation} />;

  return (
    // Preset HDRIs are downloaded from a CDN. While one loads, and if it fails
    // (offline, blocked), the built-in environment stands in, so metals never
    // render black for lack of anything to reflect.
    <ErrorBoundary fallback={() => <NeutralEnvironment intensity={intensity} rotation={rotation} />}>
      <Suspense fallback={<NeutralEnvironment intensity={intensity} rotation={rotation} />}>
        <Environment
          preset={preset}
          background={backgroundMode === "environment"}
          environmentIntensity={intensity}
          environmentRotation={[0, MathUtils.degToRad(rotation), 0]}
          backgroundRotation={[0, MathUtils.degToRad(rotation), 0]}
        />
      </Suspense>
    </ErrorBoundary>
  );
}
