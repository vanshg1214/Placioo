import { FLOOR_HINTS } from "./floor-finder";
import { startFloorAr, type FloorArSession, type FloorArStatus } from "./floor-session";

/**
 * The screen shown over the camera during our own AR, in plain DOM so the same
 * code runs on our pages and on any brand's website (through embed.js and
 * /ar-runtime.js). Its styles live in a shadow root, so the host page's CSS
 * can't change it and it can't change the host page.
 */

export type LaunchResult = "started" | "denied" | "failed";

export interface LaunchOptions {
  modelUrl: string;
  /** Whether pinching may resize the product. */
  resizable: boolean;
  /** Called when AR closes; `failed` when the product couldn't be loaded. */
  onEnd?: (reason: "closed" | "failed") => void;
}

const CSS = `
:host{all:initial}
.screen{position:fixed;inset:0;z-index:2147483647;display:flex;flex-direction:column;justify-content:space-between;box-sizing:border-box;
  padding:max(16px,env(safe-area-inset-top)) 16px max(24px,env(safe-area-inset-bottom));color:#fff;touch-action:none;user-select:none;
  font:500 14px/1.4 system-ui,-apple-system,"Segoe UI",Roboto,sans-serif;-webkit-tap-highlight-color:transparent}
.top{display:flex;align-items:flex-start;justify-content:space-between;gap:12px}
.hint{margin:0;display:flex;align-items:center;gap:8px;padding:10px 16px;border-radius:16px;background:rgba(0,0,0,.65)}
.spin{width:16px;height:16px;flex:none;border:2px solid rgba(255,255,255,.35);border-top-color:#fff;border-radius:50%;animation:s .8s linear infinite}
@keyframes s{to{transform:rotate(360deg)}}
@media (prefers-reduced-motion:reduce){.spin{animation:none}}
button{all:unset;box-sizing:border-box;display:inline-flex;align-items:center;justify-content:center;gap:8px;cursor:pointer;border-radius:999px;
  height:48px;padding:0 20px;background:rgba(0,0,0,.65);color:#fff;font:600 15px/1 system-ui,-apple-system,"Segoe UI",Roboto,sans-serif}
button:focus-visible{outline:3px solid rgba(255,255,255,.7);outline-offset:2px}
button svg{width:18px;height:18px}
.close{width:44px;height:44px;padding:0;flex:none}
.bottom{display:flex;justify-content:center;gap:12px}
.place{background:#fff;color:#000;padding:0 32px}
.place:disabled{background:rgba(255,255,255,.35);color:rgba(0,0,0,.6);cursor:default}
[hidden]{display:none!important}
`;

const icon = (path: string) =>
  `<svg viewBox="0 0 24 24" fill="none" stroke="currentColor" stroke-width="2" stroke-linecap="round" stroke-linejoin="round" aria-hidden="true">${path}</svg>`;

const HTML = `
<div class="screen">
  <div class="top">
    <p class="hint" role="status"><span class="spin"></span><span class="text"></span></p>
    <button class="close" type="button" aria-label="Close AR">${icon('<path d="M18 6 6 18M6 6l12 12"/>')}</button>
  </div>
  <div class="bottom">
    <button class="place" type="button" disabled>Place here</button>
    <button class="move" type="button" hidden>${icon('<path d="M12 2v20M2 12h20M5 9l-3 3 3 3M19 9l3 3-3 3M9 5l3-3 3 3M9 19l3 3 3-3"/>')}Move</button>
    <button class="turn" type="button" hidden>${icon('<path d="M21 12a9 9 0 1 1-3-6.7L21 8"/><path d="M21 3v5h-5"/>')}Turn</button>
  </div>
</div>`;

/** What the screen says for each status. */
export function hintFor(status: FloorArStatus, resizable: boolean): string {
  if (status.phase === "loading") return "Loading the product. Point your phone at the floor and move it slowly";
  if (status.phase === "finding") return FLOOR_HINTS[status.floor];
  if (!status.tracking) return "Lost track of the room. Point back at the floor for a moment";
  return resizable ? "Walk around it, or pinch to resize" : "Walk around it to see every side";
}

/**
 * Starts AR with its screen. Call it straight from a tap: browsers only allow
 * AR to start inside one.
 */
export async function launchFloorAr({ modelUrl, resizable, onEnd }: LaunchOptions): Promise<LaunchResult> {
  const host = document.createElement("div");
  host.setAttribute("data-placioo-ar-screen", "");
  const root = host.attachShadow({ mode: "open" });
  root.innerHTML = `<style>${CSS}</style>${HTML}`;
  document.body.appendChild(host);

  const $ = <T extends HTMLElement>(selector: string) => root.querySelector(selector) as T;
  const [text, spin, place, move, turn] = [$(".text"), $(".spin"), $<HTMLButtonElement>(".place"), $(".move"), $(".turn")];
  let session: FloorArSession | null = null;

  const show = (status: FloorArStatus) => {
    text.textContent = hintFor(status, resizable);
    spin.hidden = status.phase !== "loading";
    place.hidden = status.phase === "placed";
    place.disabled = !(status.phase === "finding" && status.floor === "ready");
    move.hidden = turn.hidden = status.phase !== "placed";
  };
  show({ phase: "loading" });

  $(".close").addEventListener("click", () => session?.end());
  place.addEventListener("click", () => session?.place());
  move.addEventListener("click", () => session?.move());
  turn.addEventListener("click", () => session?.turn(45));

  try {
    session = await startFloorAr({
      modelUrl,
      resizable,
      overlay: host,
      onStatus: show,
      onEnd: (reason) => {
        host.remove();
        onEnd?.(reason);
      },
    });
    return "started";
  } catch (error) {
    host.remove();
    console.warn("AR couldn't start", error);
    return error instanceof DOMException && error.name === "NotAllowedError" ? "denied" : "failed";
  }
}
