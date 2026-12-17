"use client";

import { useSyncExternalStore } from "react";

const subscribe = () => () => undefined;

/** This site's origin (e.g. https://studio.example.com), or "" while rendering on the server. */
export function usePageOrigin(): string {
  return useSyncExternalStore(subscribe, () => window.location.origin, () => "");
}
