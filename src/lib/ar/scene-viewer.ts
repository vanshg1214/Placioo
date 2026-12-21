/**
 * Can Google's Scene Viewer app open this model?
 *
 * Scene Viewer is the preferred Android AR (see `arModes`), but it downloads
 * the file itself and has its own glTF loader. Files it may not read keep
 * using AR in the browser, which decodes everything our own viewer does.
 */

/** Compression that Scene Viewer isn't known to read reliably. (Draco is fine.) */
const UNRELIABLE_EXTENSIONS = ["EXT_meshopt_compression", "KHR_meshopt_compression", "KHR_texture_basisu", "EXT_texture_webp"];

const GLB_MAGIC = 0x46546c67;
const JSON_START = 20;

/** Another app can only download a public https address, not a blob: or localhost one. */
export function isReachableByApps(src: string): boolean {
  try {
    const url = new URL(src);
    return url.protocol === "https:" && url.hostname !== "localhost";
  } catch {
    return false;
  }
}

/** Looks at the glTF JSON inside a GLB. Anything unreadable counts as "no". */
export function sceneViewerCanRead(glb: Uint8Array): boolean {
  if (glb.byteLength < JSON_START) return false;
  const view = new DataView(glb.buffer, glb.byteOffset, glb.byteLength);
  if (view.getUint32(0, true) !== GLB_MAGIC) return false;
  try {
    const json = JSON.parse(new TextDecoder().decode(glb.subarray(JSON_START, JSON_START + view.getUint32(12, true)))) as {
      extensionsUsed?: string[];
      extensionsRequired?: string[];
    };
    const extensions = [...(json.extensionsUsed ?? []), ...(json.extensionsRequired ?? [])];
    return !extensions.some((name) => UNRELIABLE_EXTENSIONS.includes(name));
  } catch {
    return false;
  }
}
