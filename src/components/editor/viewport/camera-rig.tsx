"use client";

import { OrbitControls } from "@react-three/drei";
import { invalidate, useThree } from "@react-three/fiber";
import { useEffect, useMemo, useRef } from "react";
import type { PerspectiveCamera } from "three";
import type { OrbitControls as OrbitControlsImpl } from "three-stdlib";

import { sizeOf, transformedBounds, viewFor, type CameraView } from "@/lib/editor/geometry";
import type { Vec3 } from "@/lib/editor/schema";
import { useEditor, useEditorApi, useScene } from "../editor-context";

const EPSILON = 1e-3;
const same = (a: readonly number[], b: readonly number[]) => a.every((value, index) => Math.abs(value - b[index]) < EPSILON);

/**
 * Camera and orbit controls.
 *
 * The saved config is the source of truth for the camera:
 *  - view buttons / "fit" write to the config; this component then moves the camera,
 *  - orbiting with the mouse writes the final position back when the drag ends
 *    (without an undo step, so undo isn't flooded with camera moves).
 * Until the user has a saved camera, the model is simply framed automatically.
 */
export function CameraRig() {
  const { store, bridge } = useEditorApi();
  const camera = useThree((state) => state.camera) as PerspectiveCamera;
  const size = useThree((state) => state.size);
  const controls = useRef<OrbitControlsImpl>(null);

  const { fov, position, target } = useEditor((state) => state.config.camera);
  const transform = useEditor((state) => state.config.transform);
  const ready = useScene((state) => state.ready);
  const nativeBounds = useScene((state) => state.nativeBounds);

  const worldBounds = useMemo(
    () => (nativeBounds ? transformedBounds(nativeBounds, transform) : null),
    [nativeBounds, transform],
  );
  const radius = worldBounds ? Math.hypot(...sizeOf(worldBounds)) / 2 : 1;

  // What the camera currently shows, so a config change we caused ourselves isn't re-applied.
  const shown = useRef<{ position: Vec3; target: Vec3 } | null>(null);
  const framedOnce = useRef(false);

  useEffect(() => {
    if (camera.fov === fov) return;
    // eslint-disable-next-line react-hooks/immutability -- three.js objects are imperative and owned by react-three-fiber; mutating them in effects is its documented pattern
    camera.fov = fov;
    camera.updateProjectionMatrix();
    invalidate();
  }, [camera, fov]);

  function moveTo(nextPosition: Vec3, nextTarget: Vec3) {
    camera.position.set(...nextPosition);
    controls.current?.target.set(...nextTarget);
    controls.current?.update();
    shown.current = { position: nextPosition, target: nextTarget };
    invalidate();
  }

  // Apply a saved/changed camera from the config.
  useEffect(() => {
    if (!ready || !position || !target) return;
    if (shown.current && same(shown.current.position, position) && same(shown.current.target, target)) return;
    moveTo(position, target);
    framedOnce.current = true;
    // eslint-disable-next-line react-hooks/exhaustive-deps -- moveTo only touches refs and stable three.js objects
  }, [ready, position, target]);

  // No saved camera: frame the model once, without marking the document as changed.
  useEffect(() => {
    if (!ready || position || framedOnce.current || !worldBounds) return;
    const aspect = size.width / Math.max(1, size.height);
    const framing = viewFor("three-quarter", worldBounds, fov, aspect);
    moveTo(framing.position, framing.target);
    framedOnce.current = true;
    // eslint-disable-next-line react-hooks/exhaustive-deps -- run once per loaded model
  }, [ready, worldBounds]);

  // Let panels move the camera to a named view; the change is saved and undoable.
  useEffect(() => {
    if (!ready || !worldBounds) return;
    bridge.getState().registerSetView((view: CameraView) => {
      const aspect = size.width / Math.max(1, size.height);
      const framing = viewFor(view, worldBounds, store.getState().config.camera.fov, aspect);
      store.getState().update((draft) => {
        draft.camera.position = framing.position;
        draft.camera.target = framing.target;
      });
    });
    return () => bridge.getState().registerSetView(null);
  }, [bridge, store, ready, worldBounds, size.width, size.height]);

  function captureCamera() {
    if (!controls.current) return;
    const nextPosition = camera.position.toArray() as Vec3;
    const nextTarget = controls.current.target.toArray() as Vec3;
    shown.current = { position: nextPosition, target: nextTarget };
    // history: false => saved, but not an undo step.
    store.getState().update(
      (draft) => {
        draft.camera.position = nextPosition;
        draft.camera.target = nextTarget;
      },
      { history: false },
    );
  }

  return (
    <OrbitControls
      ref={controls}
      makeDefault
      enableDamping
      dampingFactor={0.1}
      minDistance={radius * 0.3}
      maxDistance={Math.max(10, radius * 12)}
      maxPolarAngle={Math.PI * 0.96}
      onEnd={captureCamera}
    />
  );
}
