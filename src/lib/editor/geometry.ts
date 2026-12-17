import { Box3, Euler, MathUtils, Matrix4, Quaternion, Vector3 } from "three";

import type { TransformConfig, Vec3 } from "./schema";

/** Plain-number box so callers (and tests) don't depend on three.js types. */
export interface Bounds {
  min: Vec3;
  max: Vec3;
}

export function boundsFromBox(box: Box3): Bounds {
  return { min: [box.min.x, box.min.y, box.min.z], max: [box.max.x, box.max.y, box.max.z] };
}

export function sizeOf(bounds: Bounds): Vec3 {
  return [bounds.max[0] - bounds.min[0], bounds.max[1] - bounds.min[1], bounds.max[2] - bounds.min[2]];
}

export function centerOf(bounds: Bounds): Vec3 {
  return [
    (bounds.min[0] + bounds.max[0]) / 2,
    (bounds.min[1] + bounds.max[1]) / 2,
    (bounds.min[2] + bounds.max[2]) / 2,
  ];
}

/** Matrix equivalent to the editor's transform group (translate · rotate · uniform scale). */
export function transformMatrix(transform: TransformConfig): Matrix4 {
  const [rx, ry, rz] = transform.rotation.map(MathUtils.degToRad);
  return new Matrix4().compose(
    new Vector3(...transform.position),
    new Quaternion().setFromEuler(new Euler(rx, ry, rz, "XYZ")),
    new Vector3(transform.scale, transform.scale, transform.scale),
  );
}

/** World-space bounds of the model's untransformed bounds after applying `transform`. */
export function transformedBounds(native: Bounds, transform: TransformConfig): Bounds {
  const matrix = transformMatrix(transform);
  const box = new Box3();
  for (const x of [native.min[0], native.max[0]]) {
    for (const y of [native.min[1], native.max[1]]) {
      for (const z of [native.min[2], native.max[2]]) {
        box.expandByPoint(new Vector3(x, y, z).applyMatrix4(matrix));
      }
    }
  }
  return boundsFromBox(box);
}

/**
 * Position that puts the model's base on the floor (y = 0) and centres it
 * horizontally. AR places products by their origin, so a model whose origin
 * floats above or sinks below its base would hover or be buried.
 */
export function groundedPosition(native: Bounds, transform: TransformConfig): Vec3 {
  const at = transformedBounds(native, { ...transform, position: [0, 0, 0] });
  const [cx, , cz] = centerOf(at);
  return [-cx, -at.min[1], -cz];
}

/** Uniform scale that makes the model's largest dimension exactly `metres`. */
export function scaleForLargestDimension(native: Bounds, transform: TransformConfig, metres: number): number {
  const current = Math.max(...sizeOf(transformedBounds(native, { ...transform, scale: 1 })));
  return current > 0 ? metres / current : transform.scale;
}

/** Distance and target to frame `bounds` fully within a camera of the given vertical FOV. */
export function framingFor(bounds: Bounds, fovDegrees: number, aspect: number): { position: Vec3; target: Vec3 } {
  const size = sizeOf(bounds);
  const radius = Math.max(0.0001, Math.hypot(...size) / 2);
  const fov = MathUtils.degToRad(fovDegrees);
  const horizontalFov = 2 * Math.atan(Math.tan(fov / 2) * Math.max(0.2, aspect));
  const distance = (radius / Math.sin(Math.min(fov, horizontalFov) / 2)) * 1.05;

  const target = centerOf(bounds);
  // A pleasant three-quarter view: slightly above, rotated 35° from the front.
  const direction = new Vector3(Math.sin(0.6), 0.35, Math.cos(0.6)).normalize();
  return {
    position: [target[0] + direction.x * distance, target[1] + direction.y * distance, target[2] + direction.z * distance],
    target,
  };
}

export type CameraView = "front" | "back" | "left" | "right" | "top" | "three-quarter";

export const CAMERA_VIEWS: ReadonlyArray<{ id: CameraView; label: string }> = [
  { id: "three-quarter", label: "3/4 view" },
  { id: "front", label: "Front" },
  { id: "back", label: "Back" },
  { id: "left", label: "Left" },
  { id: "right", label: "Right" },
  { id: "top", label: "Top" },
];

const VIEW_DIRECTIONS: Record<CameraView, Vec3> = {
  "three-quarter": [Math.sin(0.6), 0.35, Math.cos(0.6)],
  front: [0, 0.05, 1],
  back: [0, 0.05, -1],
  left: [-1, 0.05, 0],
  right: [1, 0.05, 0],
  top: [0, 1, 0.001],
};

/** Camera placement looking at the model from a named direction, framed to fit. */
export function viewFor(
  view: CameraView,
  bounds: Bounds,
  fovDegrees: number,
  aspect: number,
): { position: Vec3; target: Vec3 } {
  const { position, target } = framingFor(bounds, fovDegrees, aspect);
  const distance = new Vector3(...position).distanceTo(new Vector3(...target));
  const direction = new Vector3(...VIEW_DIRECTIONS[view]).normalize();
  return {
    target,
    position: [target[0] + direction.x * distance, target[1] + direction.y * distance, target[2] + direction.z * distance],
  };
}
