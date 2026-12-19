/**
 * A turntable video of a product: the model turning once, recorded in the
 * browser with the same <model-viewer> engine (and the product's own look),
 * for social posts, product pages and adverts. Nothing is uploaded.
 */

import type { SharedProduct } from "@/lib/catalog/snapshot";

export type VideoShape = "square" | "story" | "wide";

export const VIDEO_SIZES: Record<VideoShape, { width: number; height: number; label: string; hint: string }> = {
  square: { width: 1080, height: 1080, label: "Square", hint: "Instagram and Facebook posts" },
  story: { width: 1080, height: 1920, label: "Tall", hint: "Stories, Reels and TikTok" },
  wide: { width: 1920, height: 1080, label: "Wide", hint: "Websites and YouTube" },
};

export interface TurntableOptions {
  shape: VideoShape;
  /** Length of one full turn. */
  seconds: 6 | 10;
  /** Backdrop colour. */
  background: string;
  /** Product name (and price) across the bottom. */
  caption: { title: string; subtitle: string | null; color: string } | null;
}

export interface Turntable {
  blob: Blob;
  extension: "mp4" | "webm";
}

const FPS = 30;
const LOAD_TIMEOUT_MS = 30_000;

/** MP4 plays everywhere (iPhone, Instagram, PowerPoint); WebM is the fallback for browsers that can't record MP4. */
export function pickVideoType(isSupported: (type: string) => boolean = (t) => MediaRecorder.isTypeSupported(t)) {
  const types = [
    { mime: "video/mp4;codecs=avc1.640028", extension: "mp4" as const },
    { mime: "video/mp4;codecs=avc1", extension: "mp4" as const },
    { mime: "video/mp4", extension: "mp4" as const },
    { mime: "video/webm;codecs=vp9", extension: "webm" as const },
    { mime: "video/webm", extension: "webm" as const },
  ];
  return types.find((type) => isSupported(type.mime)) ?? null;
}

/** WebCodecs (frame by frame) or, failing that, MediaRecorder (real time). */
export function canRecordVideo(): boolean {
  if (typeof window === "undefined") return false;
  if (typeof VideoEncoder !== "undefined") return true;
  return typeof MediaRecorder !== "undefined" && typeof HTMLCanvasElement.prototype.captureStream === "function" && pickVideoType() !== null;
}

/**
 * Where the camera starts: the product's saved camera, or a slightly raised
 * three-quarter view. Returns the parts of a model-viewer camera-orbit.
 */
export function startingOrbit(orbit: string | null | undefined): { theta: number; phi: string; radius: string } {
  const parts = (orbit ?? "").trim().split(/\s+/);
  const theta = parseAngle(parts[0]);
  if (parts.length !== 3 || theta === null) return { theta: 30, phi: "75deg", radius: "auto" };
  return { theta, phi: parts[1], radius: parts[2] };
}

function parseAngle(value: string | undefined): number | null {
  const match = /^(-?\d*\.?\d+)(deg|rad)?$/.exec(value ?? "");
  if (!match) return null;
  const n = Number(match[1]);
  return match[2] === "rad" ? (n * 180) / Math.PI : n;
}

export function turntableFileName(productSlug: string, shape: VideoShape, extension: string): string {
  return `${productSlug}-360-${shape}.${extension}`;
}

const frame = () => new Promise<number>((resolve) => requestAnimationFrame(resolve));

/** Height of the band under the product that holds the caption. */
const captionBand = (width: number, height: number) => Math.round((Math.min(width, height) / 1080) * 210);

type Viewer = HTMLElement & { cameraOrbit: string; jumpCameraToGoal: () => void };
type ViewerClass = { minimumRenderScale?: number };

export async function recordTurntable(
  product: SharedProduct,
  options: TurntableOptions,
  onProgress?: (fraction: number) => void,
  signal?: AbortSignal,
): Promise<Turntable> {
  const { width, height } = VIDEO_SIZES[options.shape];
  const band = options.caption ? captionBand(width, height) : 0;
  const stage = { width, height: height - band };

  // The viewer must be on screen for the browser to draw it, but people shouldn't see it.
  const scale = Math.min(window.devicePixelRatio || 1, 2);
  const host = document.createElement("div");
  host.setAttribute("aria-hidden", "true");
  host.style.cssText = `position:fixed;top:0;left:0;width:${stage.width / scale}px;height:${stage.height / scale}px;opacity:0;pointer-events:none;z-index:-1;`;

  await import("@google/model-viewer");
  const viewerClass = customElements.get("model-viewer") as unknown as ViewerClass | undefined;
  const previousScale = viewerClass?.minimumRenderScale;
  // Full resolution on every frame, even on a slow computer.
  if (viewerClass) viewerClass.minimumRenderScale = 1;

  const viewer = document.createElement("model-viewer") as Viewer;
  const look = product.viewer;
  const start = startingOrbit(look.camera?.orbit);
  viewer.setAttribute("src", product.model.url);
  viewer.setAttribute("loading", "eager");
  viewer.setAttribute("interaction-prompt", "none");
  viewer.setAttribute("tone-mapping", look.toneMapping);
  viewer.setAttribute("exposure", String(look.exposure));
  viewer.setAttribute("environment-image", look.environmentUrl ?? "neutral");
  viewer.setAttribute("shadow-intensity", String(look.shadowIntensity));
  viewer.setAttribute("shadow-softness", String(look.shadowSoftness));
  viewer.setAttribute("camera-orbit", `${start.theta}deg ${start.phi} ${start.radius}`);
  if (look.camera) {
    viewer.setAttribute("camera-target", look.camera.target);
    viewer.setAttribute("field-of-view", `${look.camera.fov}deg`);
  }
  viewer.style.cssText = "width:100%;height:100%;background:transparent;--poster-color:transparent;";
  host.append(viewer);
  document.body.append(host);

  try {
    await Promise.race([
      new Promise<void>((resolve, reject) => {
        viewer.addEventListener("load", () => resolve(), { once: true });
        viewer.addEventListener("error", () => reject(new Error("The 3D model couldn't be loaded.")), { once: true });
      }),
      new Promise<never>((_, reject) => setTimeout(() => reject(new Error("The 3D model took too long to load.")), LOAD_TIMEOUT_MS)),
    ]);
    for (let i = 0; i < 10; i++) await frame();

    const source = [...(viewer.shadowRoot?.querySelectorAll("canvas") ?? [])];
    const pick = () => source.find((c) => c.classList.contains("show")) ?? source[0];
    if (!pick()) throw new Error("The 3D view couldn't be captured.");

    const out = document.createElement("canvas");
    out.width = width;
    out.height = height;
    const ctx = out.getContext("2d");
    if (!ctx) throw new Error("The 3D view couldn't be captured.");

    const draw = () => {
      ctx.fillStyle = options.background;
      ctx.fillRect(0, 0, width, height);
      const canvas = pick();
      if (canvas) ctx.drawImage(canvas, 0, 0, stage.width, stage.height);
      if (options.caption) drawCaption(ctx, width, height, band, options.caption);
    };
    const turnTo = (fraction: number) => {
      viewer.cameraOrbit = `${start.theta + 360 * fraction}deg ${start.phi} ${start.radius}`;
      viewer.jumpCameraToGoal();
    };

    const encoder = await frameByFrameEncoder(out, width, height);
    if (encoder) return await encoder.record({ frames: options.seconds * FPS, turnTo, draw, onProgress, signal });
    return await recordLive({ out, draw, turnTo, seconds: options.seconds, shape: options.shape, onProgress, signal });
  } finally {
    host.remove();
    if (viewerClass) viewerClass.minimumRenderScale = previousScale;
  }
}

interface RecordSteps {
  turnTo: (fraction: number) => void;
  draw: () => void;
  onProgress?: (fraction: number) => void;
  signal?: AbortSignal;
}

const aborted = () => new DOMException("Recording stopped", "AbortError");

/**
 * Renders every frame, then encodes it (WebCodecs): a smooth video of exactly
 * the chosen length however slow the computer is. Null where the browser
 * can't encode H.264 MP4.
 */
async function frameByFrameEncoder(canvas: HTMLCanvasElement, width: number, height: number) {
  if (typeof VideoEncoder === "undefined") return null;
  const { BufferTarget, CanvasSource, Mp4OutputFormat, Output, QUALITY_HIGH, canEncodeVideo } = await import("mediabunny");
  if (!(await canEncodeVideo("avc", { width, height, quality: QUALITY_HIGH, frameRate: FPS }).catch(() => false))) return null;

  return {
    async record({ frames, turnTo, draw, onProgress, signal }: RecordSteps & { frames: number }): Promise<Turntable> {
      const output = new Output({ format: new Mp4OutputFormat({ fastStart: "in-memory" }), target: new BufferTarget() });
      const video = new CanvasSource(canvas, { codec: "avc", bitrate: QUALITY_HIGH, keyFrameInterval: 2 });
      output.addVideoTrack(video, { frameRate: FPS });
      await output.start();
      try {
        for (let i = 0; i < frames; i++) {
          if (signal?.aborted) throw aborted();
          turnTo(i / frames);
          // model-viewer renders the new angle on its next animation frame.
          await frame();
          await frame();
          draw();
          await video.add(i / FPS, 1 / FPS);
          onProgress?.((i + 1) / frames);
        }
        await output.finalize();
      } catch (error) {
        await output.cancel().catch(() => undefined);
        throw error;
      }
      const buffer = output.target.buffer;
      if (!buffer || buffer.byteLength === 0) throw new Error("The video came out empty. Try again.");
      return { blob: new Blob([buffer], { type: "video/mp4" }), extension: "mp4" };
    },
  };
}

/** Fallback for browsers without WebCodecs: records the screen as it turns, in real time. */
async function recordLive({
  out,
  draw,
  turnTo,
  seconds,
  shape,
  onProgress,
  signal,
}: RecordSteps & { out: HTMLCanvasElement; seconds: number; shape: VideoShape }): Promise<Turntable> {
  const type = pickVideoType();
  if (!type) throw new Error("This browser can't record video. Try Chrome, Edge or Safari.");
  draw();
  const stream = out.captureStream(FPS);
  const recorder = new MediaRecorder(stream, { mimeType: type.mime, videoBitsPerSecond: shape === "square" ? 8_000_000 : 10_000_000 });
  const chunks: Blob[] = [];
  recorder.ondataavailable = (event) => event.data.size > 0 && chunks.push(event.data);
  const stopped = new Promise<void>((resolve) => (recorder.onstop = () => resolve()));

  const duration = seconds * 1000;
  recorder.start(500);
  const began = performance.now();
  let stop = false;
  for (;;) {
    const now = await frame();
    if (signal?.aborted) {
      stop = true;
      break;
    }
    // The frame drawn now is the one rendered for the previous angle; one frame behind doesn't show.
    draw();
    const t = Math.min(1, Math.max(0, (now - began) / duration));
    turnTo(t);
    onProgress?.(t);
    if (t >= 1) {
      await frame();
      draw();
      await frame();
      break;
    }
  }
  recorder.stop();
  stream.getTracks().forEach((track) => track.stop());
  await stopped;
  if (stop) throw aborted();

  const blob = new Blob(chunks, { type: type.mime.split(";")[0] });
  if (blob.size === 0) throw new Error("The video came out empty. Keep this tab open while it records, then try again.");
  return { blob, extension: type.extension };
}

function drawCaption(
  ctx: CanvasRenderingContext2D,
  width: number,
  height: number,
  band: number,
  caption: NonNullable<TurntableOptions["caption"]>,
) {
  const unit = Math.min(width, height) / 1080;
  const left = 72 * unit;
  const font = `system-ui, -apple-system, "Segoe UI", Roboto, sans-serif`;
  const titleSize = 58 * unit;
  const subtitleSize = 40 * unit;
  const block = caption.subtitle ? titleSize + 18 * unit + subtitleSize : titleSize;
  // Vertically centred in the band, a little high so it clears the bottom edge of phones' UI.
  const top = height - band + (band - block) / 2 - 8 * unit;
  ctx.fillStyle = caption.color;
  ctx.textBaseline = "top";
  ctx.font = `600 ${titleSize}px ${font}`;
  ctx.fillText(fit(ctx, caption.title, width - 2 * left), left, top);
  if (caption.subtitle) {
    ctx.globalAlpha = 0.72;
    ctx.font = `500 ${subtitleSize}px ${font}`;
    ctx.fillText(fit(ctx, caption.subtitle, width - 2 * left), left, top + titleSize + 18 * unit);
    ctx.globalAlpha = 1;
  }
}

/** Shortens text with an ellipsis so it fits on one line. */
function fit(ctx: CanvasRenderingContext2D, text: string, max: number): string {
  if (ctx.measureText(text).width <= max) return text;
  let cut = text;
  while (cut.length > 1 && ctx.measureText(`${cut}…`).width > max) cut = cut.slice(0, -1);
  return `${cut.trimEnd()}…`;
}
