/**
 * Working out what the visitor's device can do for AR, and saying so plainly.
 * Pure functions: the browser-only inputs (user agent, touch points, whether
 * model-viewer says AR can start) are passed in, so everything is testable.
 */

export type Platform = "ios" | "android" | "desktop";

export interface DeviceInfo {
  platform: Platform;
  /** Name of the app when running inside an in-app browser (Instagram, Facebook…), else null. */
  inAppBrowser: string | null;
  /** AR needs HTTPS (or localhost). */
  secureContext: boolean;
}

const IN_APP_BROWSERS: ReadonlyArray<[RegExp, string]> = [
  [/Instagram/i, "Instagram"],
  [/FBAN|FBAV|FB_IAB|FBIOS/i, "Facebook"],
  [/MicroMessenger/i, "WeChat"],
  [/TikTok|musical_ly|BytedanceWebview/i, "TikTok"],
  [/Snapchat/i, "Snapchat"],
  [/LinkedInApp/i, "LinkedIn"],
  [/Pinterest/i, "Pinterest"],
  [/\bLine\//i, "LINE"],
  [/Twitter/i, "X (Twitter)"],
];

export function detectDevice(userAgent: string, maxTouchPoints = 0, secureContext = true): DeviceInfo {
  const isIpadOs = /Macintosh/.test(userAgent) && maxTouchPoints > 1; // iPadOS pretends to be a Mac
  const platform: Platform = /iPhone|iPad|iPod/.test(userAgent) || isIpadOs ? "ios" : /Android/i.test(userAgent) ? "android" : "desktop";
  const inApp = IN_APP_BROWSERS.find(([pattern]) => pattern.test(userAgent));
  return { platform, inAppBrowser: inApp ? inApp[1] : null, secureContext };
}

export type ArSupportState =
  | "disabled" // turned off for this product
  | "needs-model" // no AR file generated yet
  | "ready" // the AR button will work
  | "scan" // desktop: show a QR code
  | "in-app-browser" // must be reopened in the system browser
  | "insecure" // not HTTPS
  | "unsupported"; // this phone or browser cannot do AR

export interface ArSupport {
  state: ArSupportState;
  title: string;
  message: string;
}

interface SupportInput {
  device: DeviceInfo;
  arEnabled: boolean;
  hasArModel: boolean;
  /** model-viewer's `canActivateAR`; null until it has finished checking. */
  canActivateAr: boolean | null;
}

/** One clear answer to "can this visitor start AR here, and if not, what should they do?" */
export function describeArSupport({ device, arEnabled, hasArModel, canActivateAr }: SupportInput): ArSupport {
  if (!arEnabled) {
    return { state: "disabled", title: "AR is turned off", message: "Turn on “Offer AR” for this product to let customers use it." };
  }
  if (!hasArModel) {
    return { state: "needs-model", title: "AR model not generated yet", message: "Generate the AR model first. It bakes your size and material edits into the file phones use." };
  }
  if (device.inAppBrowser) {
    return {
      state: "in-app-browser",
      title: `Open this page in ${device.platform === "ios" ? "Safari" : "Chrome"}`,
      message: `${device.inAppBrowser}'s built-in browser can't launch AR. Tap the menu (⋯ or share) and choose “Open in ${device.platform === "ios" ? "Safari" : "browser"}”.`,
    };
  }
  if (device.platform === "desktop") {
    return { state: "scan", title: "Scan to view in AR", message: "AR runs on phones and tablets. Scan the code with your phone's camera." };
  }
  if (!device.secureContext) {
    return { state: "insecure", title: "AR needs a secure connection", message: "Open this page over HTTPS. Phones refuse to start AR from an insecure address." };
  }
  if (canActivateAr === null) {
    return { state: "ready", title: "Checking your device…", message: "One moment while we check AR support." };
  }
  if (canActivateAr) {
    return { state: "ready", title: "AR is ready", message: "Tap “View in your space”, then point your camera at the floor." };
  }
  return device.platform === "ios"
    ? { state: "unsupported", title: "This iPhone can't start AR here", message: "AR needs iOS 12 or later, opened in Safari. Try updating iOS or opening the page in Safari." }
    : { state: "unsupported", title: "This phone can't start AR here", message: "Android AR needs Chrome and Google's “Google Play Services for AR” (ARCore). Not every phone supports it." };
}
