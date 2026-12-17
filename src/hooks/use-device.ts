"use client";

import { useSyncExternalStore } from "react";

import { detectDevice, type DeviceInfo } from "@/lib/ar/device";

let cached: DeviceInfo | null = null;

function getSnapshot(): DeviceInfo {
  // The device never changes during a visit, so detect once and return the same object each time.
  cached ??= detectDevice(navigator.userAgent, navigator.maxTouchPoints, window.isSecureContext);
  return cached;
}

const subscribe = () => () => undefined;
const getServerSnapshot = (): DeviceInfo | null => null;

/** The visitor's device, or null during server rendering (so nothing flashes the wrong message). */
export function useDevice(): DeviceInfo | null {
  return useSyncExternalStore(subscribe, getSnapshot, getServerSnapshot);
}
