"use client";

import { Sparkles } from "@react-three/drei";
import { invalidate, useFrame } from "@react-three/fiber";
import { useEffect, useMemo, useRef, useState } from "react";
import { AdditiveBlending, Box3, Color, Vector3, type Group, type Mesh, type MeshBasicMaterial } from "three";

import { applyAllOverrides } from "@/lib/editor/materials";
import { useEditorApi, useScene } from "../editor-context";

const TURN = Math.PI * 2;
/** Radians per second at full speed: one turn in about 12 seconds. */
const SPEED = 0.52;
const GLOW = new Color("#3b82f6");

function prefersReducedMotion() {
  return typeof window !== "undefined" && window.matchMedia?.("(prefers-reduced-motion: reduce)").matches;
}

/**
 * Wraps the model and, while an AI request runs, makes it visibly "being
 * worked on": the model turns slowly on the spot, a glowing ring scans up and
 * down it, sparkles drift around it and its surfaces shimmer. When the answer
 * arrives the turn eases back to where it started, so the saved camera and
 * transform are never touched.
 */
export function AiStage({ children }: { children: React.ReactNode }) {
  const { bridge, store } = useEditorApi();
  const job = useScene((state) => state.aiJob);
  const pivot = useRef<Group>(null);
  const offset = useRef<Group>(null);
  const ring = useRef<Mesh>(null);
  const halo = useRef<Mesh>(null);

  const [frame, setFrame] = useState<{ center: Vector3; size: Vector3 } | null>(null);
  const [reduced] = useState(prefersReducedMotion);
  const anim = useRef({ active: false, speed: 0, time: 0, fade: 0, dirty: false });

  // Measure the model when a job starts, while it is still at rest.
  useEffect(() => {
    if (!job || !offset.current) return;
    const box = new Box3().setFromObject(offset.current);
    if (box.isEmpty()) return;
    anim.current.active = true;
    anim.current.dirty = true;
    setFrame({ center: box.getCenter(new Vector3()), size: box.getSize(new Vector3()) });
    invalidate();
  }, [job]);

  useEffect(() => {
    if (!job) {
      anim.current.active = false;
      invalidate();
    }
  }, [job]);

  useFrame((_, rawDelta) => {
    const a = anim.current;
    const delta = Math.min(rawDelta, 0.05);
    const p = pivot.current;
    const o = offset.current;
    if (!p || !o || !frame) return;

    // Fade the effects in while working, out when done.
    a.fade = Math.min(1, Math.max(0, a.fade + (a.active ? delta * 2.5 : -delta * 3)));
    a.time += delta;

    // Turn around the model's own vertical axis: pivot at its centre, model offset back.
    if (a.active || p.rotation.y !== 0) {
      p.position.set(frame.center.x, 0, frame.center.z);
      o.position.set(-frame.center.x, 0, -frame.center.z);
    }
    if (!reduced) {
      if (a.active) {
        a.speed = Math.min(SPEED, a.speed + delta * SPEED * 1.5);
        p.rotation.y = (p.rotation.y + a.speed * delta) % TURN;
      } else if (p.rotation.y !== 0) {
        // Settle back to where it started by the shortest way, in about a second.
        const r = p.rotation.y;
        const toRest = r > Math.PI ? TURN - r : -r;
        const step = Math.max(1.2, Math.abs(toRest) * 3) * delta;
        if (step >= Math.abs(toRest)) {
          p.rotation.y = 0;
          a.speed = 0;
        } else {
          p.rotation.y = (r + Math.sign(toRest) * step + TURN) % TURN;
        }
      }
    }
    if (!a.active && p.rotation.y === 0) {
      p.position.set(0, 0, 0);
      o.position.set(0, 0, 0);
    }

    // Scan ring: sweeps between the bottom and top of the model.
    const sweep = reduced ? 0.5 : 0.5 - 0.5 * Math.cos(a.time * 1.6);
    const y = frame.center.y - frame.size.y / 2 + sweep * frame.size.y;
    for (const mesh of [ring.current, halo.current]) {
      if (!mesh) continue;
      mesh.position.set(frame.center.x, y, frame.center.z);
      mesh.visible = a.fade > 0.01;
    }
    if (ring.current) (ring.current.material as MeshBasicMaterial).opacity = 0.75 * a.fade;
    if (halo.current) (halo.current.material as MeshBasicMaterial).opacity = 0.035 * a.fade;

    // Shimmer: a soft violet glow pulsing over every surface.
    const entries = bridge.getState().entries;
    if (a.active) {
      const pulse = reduced ? 0.08 : 0.06 + 0.08 * (0.5 + 0.5 * Math.sin(a.time * 3.2));
      for (const entry of entries) {
        entry.material.emissive.copy(GLOW);
        entry.material.emissiveIntensity = pulse * a.fade;
      }
    } else if (a.dirty) {
      // Real materials back (including what the AI just applied), once.
      a.dirty = false;
      applyAllOverrides(entries, store.getState().config.materials);
    }

    if (a.active || a.fade > 0 || p.rotation.y !== 0) invalidate();
    else if (!bridge.getState().aiIdle) bridge.getState().setAiIdle(true);
  });

  const radius = frame ? Math.max(frame.size.x, frame.size.z) * 0.62 + 0.01 : 0.1;
  const sparkleScale = useMemo<[number, number, number]>(
    () => (frame ? [frame.size.x * 1.5 + 0.05, frame.size.y * 1.2 + 0.05, frame.size.z * 1.5 + 0.05] : [1, 1, 1]),
    [frame],
  );

  return (
    <>
      <group ref={pivot}>
        <group ref={offset}>{children}</group>
      </group>

      {frame && (
        <>
          <mesh ref={ring} rotation-x={-Math.PI / 2} visible={false} renderOrder={10}>
            <torusGeometry args={[radius, radius * 0.005 + 0.0006, 8, 128]} />
            <meshBasicMaterial color="#93c5fd" transparent opacity={0} blending={AdditiveBlending} depthWrite={false} toneMapped={false} />
          </mesh>
          <mesh ref={halo} rotation-x={-Math.PI / 2} visible={false} renderOrder={9}>
            <circleGeometry args={[radius, 64]} />
            <meshBasicMaterial color="#60a5fa" transparent opacity={0} blending={AdditiveBlending} depthWrite={false} toneMapped={false} />
          </mesh>
          {job && !reduced && (
            <Sparkles
              position={frame.center.toArray()}
              scale={sparkleScale}
              count={14}
              size={1.2}
              speed={0.4}
              color="#bfdbfe"
              opacity={0.6}
            />
          )}
        </>
      )}
    </>
  );
}
