/**
 * The "scan the floor" step of Google's AR viewer (model-viewer), like IKEA's:
 * while the phone looks for the floor, a prompt asks to move it slowly and the
 * product stays hidden; once the floor is found the product appears already
 * standing on it, instead of floating in the air and then dropping down.
 *
 * Plain DOM, so it works on our pages and on brands' websites (ar-runtime).
 * The prompt is a child of <model-viewer>, which shows it over the camera in AR.
 */

export type ScanPlacement = "floor" | "wall";

interface Object3DLike {
  visible: boolean;
  position: { y: number };
}

/** How long to scan before showing the product anyway. */
const FALLBACK_MS = 12_000;

const TEXT = {
  floor: "Move your phone slowly to scan the floor",
  wall: "Point your phone at the wall and move it slowly",
  placed: "Drag to move it. Twist with two fingers to turn it",
};

const CSS = `
:host{all:initial;position:absolute;inset:0;pointer-events:none;display:none}
:host([data-on]){display:block}
.box{position:absolute;left:50%;bottom:max(96px,calc(env(safe-area-inset-bottom) + 72px));transform:translateX(-50%);display:flex;
  flex-direction:column;align-items:center;gap:14px;width:min(320px,calc(100% - 32px));color:#fff;text-align:center;
  font:500 15px/1.4 system-ui,-apple-system,"Segoe UI",Roboto,sans-serif}
.box[hidden]{display:none}
p{margin:0;padding:10px 16px;border-radius:16px;background:rgba(0,0,0,.6)}
svg{width:72px;height:72px;filter:drop-shadow(0 2px 6px rgba(0,0,0,.45));animation:sweep 2.4s ease-in-out infinite}
@keyframes sweep{0%,100%{transform:translateX(-28px) rotate(-8deg)}50%{transform:translateX(28px) rotate(8deg)}}
@media (prefers-reduced-motion:reduce){svg{animation:none}}
`;

// A phone tilted towards a floor grid.
const PHONE =
  '<svg viewBox="0 0 72 72" fill="none" aria-hidden="true"><path d="M6 62h60M14 54h44M24 46h24" stroke="#fff" stroke-width="2" stroke-linecap="round" opacity=".7"/>' +
  '<rect x="24" y="6" width="24" height="38" rx="4" fill="rgba(0,0,0,.35)" stroke="#fff" stroke-width="2.5"/><path d="M33 39h6" stroke="#fff" stroke-width="2.5" stroke-linecap="round"/></svg>';

/** model-viewer keeps its 3D scene under an unexported symbol; null when that ever changes (then nothing is hidden). */
function productOf(viewer: HTMLElement): Object3DLike | null {
  const key = Object.getOwnPropertySymbols(viewer).find((symbol) => symbol.description === "scene");
  const scene = key ? (viewer as unknown as Record<symbol, { scenePivot?: Object3DLike } | undefined>)[key] : undefined;
  const pivot = scene?.scenePivot;
  return pivot && typeof pivot.visible === "boolean" && pivot.position ? pivot : null;
}

/** Adds the scan step to a <model-viewer>. Returns a function that removes it. */
export function addFloorScan(viewer: HTMLElement, placement: ScanPlacement): () => void {
  const host = document.createElement("div");
  host.setAttribute("aria-live", "polite");
  const root = host.attachShadow({ mode: "open" });
  root.innerHTML = `<style>${CSS}</style><div class="box scan">${PHONE}<p>${TEXT[placement]}</p></div><div class="box done" hidden><p>${TEXT.placed}</p></div>`;
  const [scan, done] = [root.querySelector<HTMLElement>(".scan")!, root.querySelector<HTMLElement>(".done")!];
  viewer.appendChild(host);

  let timer: ReturnType<typeof setInterval> | undefined;
  let hideHint: ReturnType<typeof setTimeout> | undefined;
  let fallback: ReturnType<typeof setTimeout> | undefined;
  const stopTimers = () => {
    clearInterval(timer);
    clearTimeout(hideHint);
    clearTimeout(fallback);
  };
  const reveal = (product: Object3DLike | null) => {
    if (product) product.visible = true;
    scan.hidden = true;
    done.hidden = false;
    hideHint = setTimeout(() => host.removeAttribute("data-on"), 3500);
  };

  const onStatus = (event: Event) => {
    const status = (event as CustomEvent<{ status: string }>).detail?.status;
    const product = productOf(viewer);
    if (status === "session-started") {
      stopTimers();
      if (product) product.visible = false;
      scan.hidden = false;
      done.hidden = true;
      host.setAttribute("data-on", "");
      // Never leave the product hidden: if no floor is found for a while, show it anyway and keep asking to scan.
      if (product) fallback = setTimeout(() => (product.visible = true), FALLBACK_MS);
    } else if (status === "object-placed") {
      stopTimers();
      if (!product) return reveal(null);
      // It glides down to the floor first; show it once it has settled there (or after 1.5 s).
      let last = product.position.y;
      let still = 0;
      const started = Date.now();
      timer = setInterval(() => {
        const y = product.position.y;
        still = Math.abs(y - last) < 0.001 ? still + 1 : 0;
        last = y;
        if (still >= 2 || Date.now() - started > 1500) {
          clearInterval(timer);
          reveal(product);
        }
      }, 50);
    } else if (status === "not-presenting" || status === "failed") {
      stopTimers();
      if (product) product.visible = true; // the normal 3D view must never stay hidden
      host.removeAttribute("data-on");
    }
  };

  viewer.addEventListener("ar-status", onStatus);
  return () => {
    stopTimers();
    viewer.removeEventListener("ar-status", onStatus);
    const product = productOf(viewer);
    if (product) product.visible = true;
    host.remove();
  };
}
