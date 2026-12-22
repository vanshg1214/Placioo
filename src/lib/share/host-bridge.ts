/**
 * Lets our viewer inside a brand's website (an iframe) start AR through the
 * brand's page. A frame isn't allowed to use the camera for AR, but the page
 * around it is, when it runs our embed.js: the tap in the frame counts as a tap
 * on the page, so embed.js can start AR in the same moment.
 *
 * embed.js answers "placioo:hello" with "placioo:host" to frames it created.
 * Plain iframes pasted without embed.js never get an answer, and keep opening
 * the product page instead.
 */

let host: Window | null = null;
let listening = false;

export interface HostArRequest {
  modelUrl: string;
  resizable: boolean;
  pageUrl: string;
}

/** Call once in a page that may be inside a brand's website. */
export function listenForHost(): void {
  if (listening || typeof window === "undefined" || window.parent === window) return;
  listening = true;
  window.addEventListener("message", (event) => {
    if (event.source === window.parent && (event.data as { type?: unknown } | null)?.type === "placioo:host") host = window.parent;
  });
  window.parent.postMessage({ type: "placioo:hello" }, "*");
}

/** Asks the brand's page to start AR. False when no page of ours is listening. */
export function askHostForAr(request: HostArRequest): boolean {
  if (!host) return false;
  host.postMessage({ type: "placioo:ar", ...request }, "*");
  return true;
}
