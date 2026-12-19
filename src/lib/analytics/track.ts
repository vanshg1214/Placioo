import { getBackend } from "@/lib/data";
import { isBot, type TrackEvent } from "./events";

/**
 * Counts one event from a public page, at most once per browser tab session
 * for each product, kind and source (so reloading doesn't inflate the numbers).
 * Fire and forget: it never throws and never delays the page.
 */
export function track(event: TrackEvent): void {
  if (typeof window === "undefined" || isBot(navigator.userAgent)) return;
  const key = `placioo.counted.${event.kind}.${event.source}.${event.brand}/${event.product}`;
  try {
    if (sessionStorage.getItem(key)) return;
    sessionStorage.setItem(key, "1");
  } catch {
    // Storage blocked (private mode, sandboxed frame): count it anyway.
  }

  const backend = getBackend();
  if (backend.kind === "local") {
    void backend.analytics.record(event).catch(() => undefined);
    return;
  }
  const body = JSON.stringify(event);
  try {
    if (navigator.sendBeacon?.("/api/track", new Blob([body], { type: "text/plain" }))) return;
  } catch {
    // fall through to fetch
  }
  void fetch("/api/track", { method: "POST", body, keepalive: true, headers: { "Content-Type": "text/plain" } }).catch(() => undefined);
}
