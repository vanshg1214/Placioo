"use client";

import { ContactShadows, Grid } from "@react-three/drei";

import { sizeOf, transformedBounds } from "@/lib/editor/geometry";
import { useEditor, useScene } from "../editor-context";

/** Floor reference: optional grid plus a soft contact shadow under the product. */
export function Ground() {
  const showGrid = useEditor((state) => state.config.view.grid);
  const shadows = useEditor((state) => state.config.shadows);
  const transform = useEditor((state) => state.config.transform);
  const backgroundColor = useEditor((state) => state.config.background.color);
  const nativeBounds = useScene((state) => state.nativeBounds);

  const world = nativeBounds ? transformedBounds(nativeBounds, transform) : null;
  const size = world ? sizeOf(world) : [1, 1, 1];
  const span = Math.max(size[0], size[2], 0.2);
  const height = Math.max(size[1], 0.1);

  const dark = isDark(backgroundColor);

  return (
    <>
      {shadows.enabled && (
        <ContactShadows
          position={[0, 0.0005, 0]}
          opacity={shadows.opacity}
          blur={shadows.blur}
          scale={span * 5}
          far={height * 2 + 0.5}
          resolution={1024}
          color="#000000"
        />
      )}
      {showGrid && (
        <Grid
          position={[0, -0.001, 0]}
          infiniteGrid
          cellSize={0.1}
          sectionSize={1}
          cellThickness={0.5}
          sectionThickness={0.9}
          cellColor={dark ? "#36373c" : "#d9d9d6"}
          sectionColor={dark ? "#4a4b51" : "#bdbdb9"}
          fadeDistance={Math.max(4, span * 8)}
          fadeStrength={2.5}
        />
      )}
    </>
  );
}

function isDark(hex: string): boolean {
  const value = Number.parseInt(hex.slice(1), 16);
  const [r, g, b] = [(value >> 16) & 255, (value >> 8) & 255, value & 255];
  return 0.2126 * r + 0.7152 * g + 0.0722 * b < 110;
}
