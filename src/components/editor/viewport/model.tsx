"use client";

import { useGLTF } from "@react-three/drei";
import { invalidate, type ThreeEvent } from "@react-three/fiber";
import { useEffect, useMemo } from "react";
import { Box3, MathUtils, Mesh, type Object3D } from "three";
import { clone as cloneScene } from "three/examples/jsm/utils/SkeletonUtils.js";

import { boundsFromBox } from "@/lib/editor/geometry";
import { applyAllOverrides, collectMaterials } from "@/lib/editor/materials";
import { useEditor, useEditorApi } from "../editor-context";

/**
 * The product model. The loader's scene is cached and shared, so the editor
 * works on its own clone with its own copies of every material; the original
 * file's data is never modified.
 */
export function Model({ url }: { url: string }) {
  const { bridge } = useEditorApi();
  const gltf = useGLTF(url);

  const prepared = useMemo(() => {
    const root = cloneScene(gltf.scene) as Object3D;
    // Key materials by their position in the file, so the AR export can find them again.
    const entries = collectMaterials(root, (material) => gltf.parser.associations.get(material)?.materials);
    root.traverse((object) => {
      if (object instanceof Mesh) {
        object.castShadow = true;
        object.receiveShadow = true;
      }
    });
    return { root, entries, nativeBounds: boundsFromBox(new Box3().setFromObject(root)) };
  }, [gltf]);

  // Publish the model's materials and bounds to the side panels.
  useEffect(() => {
    bridge.getState().setScene({ entries: prepared.entries, nativeBounds: prepared.nativeBounds });
    return () => {
      bridge.getState().clearScene();
      for (const entry of prepared.entries) entry.material.dispose();
    };
  }, [bridge, prepared]);

  // Never leave the pointer cursor behind when the editor closes.
  useEffect(() => () => void (document.body.style.cursor = ""), []);

  const overrides = useEditor((state) => state.config.materials);
  useEffect(() => {
    applyAllOverrides(prepared.entries, overrides);
    invalidate();
  }, [prepared, overrides]);

  const { position, rotation, scale } = useEditor((state) => state.config.transform);

  /** Clicking a part selects its material. A drag (orbiting) is not a click. */
  function handleClick(event: ThreeEvent<MouseEvent>) {
    if (event.delta > 4 || !(event.object instanceof Mesh)) return;
    event.stopPropagation();
    const mesh = event.object;
    const material = Array.isArray(mesh.material) ? mesh.material[event.face?.materialIndex ?? 0] : mesh.material;
    const entry = prepared.entries.find((item) => item.material === material);
    if (entry) bridge.getState().selectMaterial(entry.key);
  }

  return (
    <group
      position={position}
      rotation={[MathUtils.degToRad(rotation[0]), MathUtils.degToRad(rotation[1]), MathUtils.degToRad(rotation[2])]}
      scale={scale}
    >
      <primitive
        object={prepared.root}
        onClick={handleClick}
        onPointerOver={(event: ThreeEvent<PointerEvent>) => {
          event.stopPropagation();
          document.body.style.cursor = "pointer";
        }}
        onPointerOut={() => {
          document.body.style.cursor = "";
        }}
      />
    </group>
  );
}
