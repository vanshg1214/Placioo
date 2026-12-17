"use client";

import { useThree } from "@react-three/fiber";
import { useEffect } from "react";

import { useEditorApi } from "../editor-context";

/**
 * Lets panels outside the canvas take a picture of the viewport (for AI).
 *
 * The canvas renders on demand and does not keep its drawing buffer, so a
 * plain toDataURL() can return a blank image. Rendering a frame and reading
 * it in the same task always returns what is on screen.
 */
export function ViewportCapture() {
  const { bridge } = useEditorApi();
  const gl = useThree((state) => state.gl);
  const scene = useThree((state) => state.scene);
  const camera = useThree((state) => state.camera);

  useEffect(() => {
    bridge.getState().registerCapture((maxSize = 1024) => {
      try {
        gl.render(scene, camera);
        const source = gl.domElement;
        const ratio = Math.min(1, maxSize / Math.max(source.width, source.height));
        const out = document.createElement("canvas");
        out.width = Math.max(1, Math.round(source.width * ratio));
        out.height = Math.max(1, Math.round(source.height * ratio));
        const context = out.getContext("2d");
        if (!context) return null;
        // JPEG has no transparency: put the product on white, like a studio photo.
        context.fillStyle = "#ffffff";
        context.fillRect(0, 0, out.width, out.height);
        context.drawImage(source, 0, 0, out.width, out.height);
        return out.toDataURL("image/jpeg", 0.85);
      } catch {
        return null;
      }
    });
    return () => bridge.getState().registerCapture(null);
  }, [bridge, gl, scene, camera]);

  return null;
}
