import type { UsdzConverter } from "@/lib/data/types";
import type { ArPlacement } from "./schema";

/**
 * Makes the iPhone/iPad AR file (USDZ) from an AR-ready GLB, in the browser.
 *
 * Quick Look only opens USDZ. model-viewer normally converts on the visitor's
 * phone at the moment they tap AR; doing it once at publish time instead lets a
 * plain link or an embedded button on any website open AR in one tap. It is the
 * same three.js exporter model-viewer uses, so the result looks the same.
 *
 * Browser only (it decodes textures). Loaded on demand: three's loaders are big.
 */
export const usdzConverter = (placement: ArPlacement): UsdzConverter => async (glb) => {
  const [{ GLTFLoader }, { DRACOLoader }, { MeshoptDecoder }, { USDZExporter }] = await Promise.all([
    import("three/examples/jsm/loaders/GLTFLoader.js"),
    import("three/examples/jsm/loaders/DRACOLoader.js"),
    import("three/examples/jsm/libs/meshopt_decoder.module.js"),
    import("three/examples/jsm/exporters/USDZExporter.js"),
  ]);

  const draco = new DRACOLoader().setDecoderPath("https://www.gstatic.com/draco/versioned/decoders/1.5.5/");
  const loader = new GLTFLoader().setDRACOLoader(draco).setMeshoptDecoder(MeshoptDecoder);

  try {
    const buffer = glb.buffer.slice(glb.byteOffset, glb.byteOffset + glb.byteLength) as ArrayBuffer;
    const gltf = await loader.parseAsync(buffer, "");
    const usdz = await new USDZExporter().parseAsync(gltf.scene, {
      // Quick Look rejects some valid USD; this keeps materials within what it accepts.
      quickLookCompatible: true,
      ar: {
        anchoring: { type: "plane" },
        planeAnchoring: { alignment: placement === "wall" ? "vertical" : "horizontal" },
      },
      maxTextureSize: 2048,
    });
    return new Uint8Array(usdz);
  } finally {
    draco.dispose();
  }
};
