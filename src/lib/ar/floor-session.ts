import {
  AnimationMixer,
  Box3,
  Color,
  DirectionalLight,
  Group,
  HemisphereLight,
  Matrix4,
  Mesh,
  MeshBasicMaterial,
  NeutralToneMapping,
  PCFShadowMap,
  PerspectiveCamera,
  PlaneGeometry,
  PMREMGenerator,
  Quaternion,
  RingGeometry,
  Scene,
  ShadowMaterial,
  Timer,
  Vector3,
  WebGLRenderer,
  type Object3D,
} from "three";
import { RoomEnvironment } from "three/examples/jsm/environments/RoomEnvironment.js";
import { DRACOLoader } from "three/examples/jsm/loaders/DRACOLoader.js";
import { GLTFLoader } from "three/examples/jsm/loaders/GLTFLoader.js";
import { KTX2Loader } from "three/examples/jsm/loaders/KTX2Loader.js";
import { MeshoptDecoder } from "three/examples/jsm/libs/meshopt_decoder.module.js";
import { XREstimatedLight } from "three/examples/jsm/webxr/XREstimatedLight.js";

import { FloorFinder, type FloorState } from "./floor-finder";
import { avoidInvisibleArModels } from "./webxr-fix";

/**
 * AR inside Chrome on Android for products that stand on the floor.
 *
 * What makes the product stay put, compared with model-viewer's own AR:
 *  - it can only be placed on a tracked, level floor (see FloorFinder),
 *  - it is attached to an anchor: a point in the real room that the phone keeps
 *    correcting. Its position is read back from the anchor every frame, and never
 *    smoothed: when the phone corrects its map, camera and anchor move together,
 *    so easing the product towards its place is exactly what would look like sliding,
 *  - nothing moves it by accident: only the Move and Turn buttons do.
 *
 * Browser only, loaded on demand.
 */

export type FloorArStatus =
  | { phase: "loading" }
  | { phase: "finding"; floor: FloorState }
  | { phase: "placed"; tracking: boolean };

export interface FloorArSession {
  /** Puts the product where the ring is, as soon as the floor is ready (forgotten if that takes too long). */
  place(): void;
  /** Picks the product up again to choose another spot. */
  move(): void;
  /** Turns the product on the spot, in degrees. */
  turn(degrees: number): void;
  end(): void;
}

interface FloorArOptions {
  modelUrl: string;
  /** Element shown on top of the camera: the instructions and buttons. */
  overlay: HTMLElement;
  /** Whether pinching may resize the product (it is shown at its real size otherwise). */
  resizable: boolean;
  onStatus: (status: FloorArStatus) => void;
  /** `failed` when the product couldn't be loaded. */
  onEnd: (reason: "closed" | "failed") => void;
}

const SCALE_LIMITS = [0.25, 4] as const;
/** Consecutive frames without a position before saying the room was lost. */
const LOST_FRAMES = 15;
/** How long a tap on "Place here" stays valid: the tap itself can shake the phone out of "ready" for a moment. */
const PLACE_REQUEST_MS = 1500;
const UP = new Vector3(0, 1, 0);

/** Can this browser run it? (Android Chrome with Google Play Services for AR.) */
export async function supportsFloorAr(): Promise<boolean> {
  if (typeof XRSession === "undefined" || typeof XRHitTestResult === "undefined" || !("createAnchor" in XRHitTestResult.prototype)) return false;
  try {
    return (await navigator.xr?.isSessionSupported("immersive-ar")) ?? false;
  } catch {
    return false; // e.g. inside another site's frame
  }
}

/** The direction something faces, as an angle around the vertical. */
function headingOf(rotation: Quaternion): number {
  const forward = new Vector3(0, 0, 1).applyQuaternion(rotation);
  return Math.atan2(forward.x, forward.z);
}

/** Loads the product and stands it centred on the origin, whatever the file says. */
async function loadProduct(url: string, renderer: WebGLRenderer): Promise<{ product: Group; size: Vector3; mixer: AnimationMixer | null }> {
  const draco = new DRACOLoader().setDecoderPath("https://www.gstatic.com/draco/versioned/decoders/1.5.5/");
  const ktx2 = new KTX2Loader().setTranscoderPath("https://www.gstatic.com/basis-universal/versioned/2021-04-15-ba1c3e4/").detectSupport(renderer);
  try {
    const gltf = await new GLTFLoader().setDRACOLoader(draco).setKTX2Loader(ktx2).setMeshoptDecoder(MeshoptDecoder).loadAsync(url);
    const product = new Group();
    product.add(gltf.scene);
    const box = new Box3().setFromObject(gltf.scene, true);
    const center = box.getCenter(new Vector3());
    gltf.scene.position.x -= center.x;
    gltf.scene.position.y -= box.min.y;
    gltf.scene.position.z -= center.z;
    product.traverse((node) => {
      if ((node as Mesh).isMesh) {
        node.castShadow = true;
        node.receiveShadow = true;
      }
    });
    const mixer = gltf.animations.length > 0 ? new AnimationMixer(gltf.scene) : null;
    if (mixer) mixer.clipAction(gltf.animations[0]).play();
    return { product, size: box.getSize(new Vector3()), mixer };
  } finally {
    draco.dispose();
    ktx2.dispose();
  }
}

function disposeAll(root: Object3D) {
  root.traverse((node) => {
    const mesh = node as Mesh;
    mesh.geometry?.dispose();
    for (const material of [mesh.material ?? []].flat()) {
      for (const value of Object.values(material)) if ((value as { isTexture?: boolean } | null)?.isTexture) (value as { dispose(): void }).dispose();
      material.dispose();
    }
  });
}

/**
 * Starts AR. Call it directly from a tap: browsers refuse otherwise. Rejects
 * when AR can't start (e.g. camera permission was denied).
 */
export async function startFloorAr({ modelUrl, overlay, resizable, onStatus, onEnd }: FloorArOptions): Promise<FloorArSession> {
  avoidInvisibleArModels();
  const session = await navigator.xr!.requestSession("immersive-ar", {
    requiredFeatures: ["hit-test", "anchors", "dom-overlay"],
    optionalFeatures: ["light-estimation"],
    domOverlay: { root: overlay },
  });

  const cleanups: Array<() => void> = [];
  let ended = false;
  let failed = false;
  session.addEventListener("end", () => {
    ended = true;
    for (const cleanup of cleanups.reverse()) cleanup();
    onEnd(failed ? "failed" : "closed");
  });

  try {
    return await run();
  } catch (error) {
    failed = true;
    if (!ended) await session.end().catch(() => undefined);
    throw error;
  }

  async function run(): Promise<FloorArSession> {
    onStatus({ phase: "loading" });

    const renderer = new WebGLRenderer({ antialias: true, alpha: true });
    cleanups.push(() => {
      renderer.setAnimationLoop(null);
      renderer.dispose();
    });
    renderer.toneMapping = NeutralToneMapping;
    renderer.shadowMap.enabled = true;
    renderer.shadowMap.type = PCFShadowMap;
    renderer.xr.enabled = true;
    renderer.xr.setReferenceSpaceType("local");

    const scene = new Scene();
    cleanups.push(() => disposeAll(scene));
    const camera = new PerspectiveCamera(60, 1, 0.05, 60);

    // Neutral studio light until the phone has measured the light in the room.
    const pmrem = new PMREMGenerator(renderer);
    const studio = pmrem.fromScene(new RoomEnvironment(), 0.04);
    pmrem.dispose();
    cleanups.push(() => studio.dispose());
    scene.environment = studio.texture;
    const ambient = new HemisphereLight(0xffffff, 0xb0b0b0, 0.6);
    scene.add(ambient);
    const estimated = new XREstimatedLight(renderer);
    estimated.addEventListener("estimationstart", () => {
      scene.add(estimated);
      ambient.visible = false;
      if (estimated.environment) scene.environment = estimated.environment;
    });
    estimated.addEventListener("estimationend", () => {
      scene.remove(estimated);
      ambient.visible = true;
      scene.environment = studio.texture;
    });

    /** Everything that stands on the floor: the product, its shadow and the light that casts it. */
    const spot = new Group();
    spot.visible = false;
    scene.add(spot);

    const ring = new Mesh(new RingGeometry(0.09, 0.105, 48).rotateX(-Math.PI / 2), new MeshBasicMaterial({ color: new Color("#ffffff"), transparent: true, opacity: 0.55, depthTest: false }));
    ring.visible = false;
    scene.add(ring);

    await renderer.xr.setSession(session);
    const viewerSpace = await session.requestReferenceSpace("viewer");
    const hitSource = await session.requestHitTestSource!({ space: viewerSpace });
    if (hitSource) cleanups.push(() => hitSource.cancel());

    const finder = new FloorFinder();
    const timer = new Timer();
    let product: Group | null = null;
    let mixer: AnimationMixer | null = null;
    let phase: "finding" | "placed" = "finding";
    let placeRequestedAt: number | null = null;
    let anchor: XRAnchor | null = null;
    let anchorHeading: number | null = null;
    let heading = 0;
    let lastHit: XRHitTestResult | null = null;
    let lostFrames = 0;
    let reported = "";

    const report = (status: FloorArStatus) => {
      const key = JSON.stringify(status);
      if (key !== reported && !ended) onStatus(status);
      reported = key;
    };

    const dropAnchor = () => {
      try {
        anchor?.delete();
      } catch {
        // the phone already let go of it
      }
      anchor = null;
      anchorHeading = null;
    };

    loadProduct(modelUrl, renderer).then(
      (loaded) => {
        if (ended) return disposeAll(loaded.product);
        product = loaded.product;
        mixer = loaded.mixer;
        spot.add(product, ...floorShadow(loaded.size));
      },
      (error) => {
        console.error("Couldn't load the product for AR", error);
        failed = true;
        void session.end().catch(() => undefined);
      },
    );

    const position = new Vector3();
    const rotation = new Quaternion();
    const matrix = new Matrix4();
    const phone = new Vector3();

    const placeAt = async (hit: XRHitTestResult) => {
      phase = "placed";
      ring.visible = false;
      // Face the visitor, upright, whatever way the phone is tilted.
      heading = Math.atan2(phone.x - position.x, phone.z - position.z);
      spot.position.copy(position);
      spot.quaternion.setFromAxisAngle(UP, heading);
      spot.visible = true;
      try {
        const created = await hit.createAnchor!();
        if (ended || phase !== "placed" || anchor) created?.delete();
        else anchor = created ?? null;
        if (anchor) return;
      } catch (error) {
        console.warn("The phone couldn't anchor the product", error);
      }
      // Never leave a product standing without an anchor: that is the sliding this exists to prevent.
      if (!ended && phase === "placed" && !anchor) api.move();
    };

    renderer.setAnimationLoop((time, frame) => {
      timer.update(time);
      const space = renderer.xr.getReferenceSpace();
      if (!frame || !space) return;
      const viewer = frame.getViewerPose(space);
      const tracked = Boolean(viewer) && !viewer!.emulatedPosition;
      lostFrames = tracked ? 0 : lostFrames + 1;

      if (viewer) phone.set(viewer.transform.position.x, viewer.transform.position.y, viewer.transform.position.z);

      if (phase === "finding") {
        lastHit = (tracked && hitSource && frame.getHitTestResults(hitSource)[0]) || null;
        const pose = lastHit?.getPose(space) ?? null;
        if (pose) {
          matrix.fromArray(pose.transform.matrix);
          position.setFromMatrixPosition(matrix);
          rotation.setFromRotationMatrix(matrix);
        }
        if (lostFrames === LOST_FRAMES) finder.reset();
        const floor = finder.update({
          time,
          hit: pose ? { y: position.y, up: new Vector3(0, 1, 0).applyQuaternion(rotation).y } : null,
          phone: [phone.x, phone.y, phone.z],
        });

        ring.visible = floor === "ready" || floor === "settling";
        ring.position.copy(position);
        ring.scale.setScalar(floor === "ready" ? 1.6 : 1);
        (ring.material as MeshBasicMaterial).opacity = floor === "ready" ? 1 : 0.45;

        report(product ? { phase: "finding", floor } : { phase: "loading" });
        if (placeRequestedAt !== null && floor === "ready" && product && lastHit) {
          placeRequestedAt = null;
          void placeAt(lastHit);
        } else if (placeRequestedAt !== null && performance.now() - placeRequestedAt > PLACE_REQUEST_MS) {
          placeRequestedAt = null;
        }
      } else {
        const pose = anchor && frame.trackedAnchors?.has(anchor) !== false ? frame.getPose(anchor.anchorSpace, space) : null;
        if (pose) {
          matrix.fromArray(pose.transform.matrix);
          rotation.setFromRotationMatrix(matrix);
          // Follow the anchor's position and heading, but always stand upright.
          const now = headingOf(rotation);
          anchorHeading ??= now;
          spot.position.setFromMatrixPosition(matrix);
          spot.quaternion.setFromAxisAngle(UP, heading + now - anchorHeading);
        }
        report({ phase: "placed", tracking: lostFrames < LOST_FRAMES });
      }

      mixer?.update(timer.getDelta());
      renderer.render(scene, camera);
    });

    if (resizable) cleanups.push(listenForPinch(overlay, (factor) => {
      if (phase === "placed") spot.scale.setScalar(Math.min(SCALE_LIMITS[1], Math.max(SCALE_LIMITS[0], spot.scale.x * factor)));
    }));

    const api: FloorArSession = {
      place: () => {
        placeRequestedAt = performance.now();
      },
      move: () => {
        placeRequestedAt = null;
        dropAnchor();
        spot.visible = false;
        phase = "finding";
      },
      turn: (degrees) => {
        heading += (degrees * Math.PI) / 180;
      },
      end: () => {
        if (!ended) void session.end().catch(() => undefined);
      },
    };
    return api;
  }
}

/** A soft shadow under the product: without it, even a perfectly still product seems to float. */
function floorShadow(size: Vector3): Object3D[] {
  const reach = Math.max(size.x, size.z, size.y * 0.6, 0.1);
  const light = new DirectionalLight(0xffffff, 1);
  light.position.set(reach * 0.35, size.y + reach * 2, reach * 0.35);
  light.castShadow = true;
  light.shadow.mapSize.set(1024, 1024);
  light.shadow.radius = 6;
  light.shadow.bias = -0.0005;
  light.shadow.normalBias = reach * 0.004;
  const view = light.shadow.camera;
  view.left = view.bottom = -reach * 1.2;
  view.right = view.top = reach * 1.2;
  view.near = reach * 0.1;
  view.far = size.y + reach * 4;

  const floor = new Mesh(new PlaneGeometry(reach * 3, reach * 3).rotateX(-Math.PI / 2), new ShadowMaterial({ opacity: 0.35 }));
  floor.receiveShadow = true;
  return [light, light.target, floor];
}

/** Calls `onPinch` with how much two fingers moved apart since last time. Returns how to stop. */
function listenForPinch(element: HTMLElement, onPinch: (factor: number) => void): () => void {
  let distance = 0;
  const move = (event: TouchEvent) => {
    if (event.touches.length !== 2) return void (distance = 0);
    const [a, b] = [event.touches[0], event.touches[1]];
    const now = Math.hypot(a.clientX - b.clientX, a.clientY - b.clientY);
    if (distance > 0 && now > 0) onPinch(now / distance);
    distance = now;
  };
  const stop = () => void (distance = 0);
  element.addEventListener("touchmove", move, { passive: true });
  element.addEventListener("touchend", stop);
  return () => {
    element.removeEventListener("touchmove", move);
    element.removeEventListener("touchend", stop);
  };
}
