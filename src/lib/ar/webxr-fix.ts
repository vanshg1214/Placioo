/**
 * Chrome 156 can show the camera but no 3D model when a page draws AR through
 * WebXR's newer "projection layers" (crbug.com/577162402). Without this method
 * three.js, and so model-viewer, draws the older way, which works everywhere.
 * Call before AR starts; harmless to repeat.
 */
export function avoidInvisibleArModels(): void {
  const binding = (globalThis as { XRWebGLBinding?: { prototype: object } }).XRWebGLBinding;
  if (binding && Object.getOwnPropertyDescriptor(binding.prototype, "createProjectionLayer")?.configurable) {
    delete (binding.prototype as { createProjectionLayer?: unknown }).createProjectionLayer;
  }
}
