import type { DetailedHTMLProps, HTMLAttributes } from "react";

/**
 * JSX typings for the <model-viewer> custom element
 * (https://modelviewer.dev). Only the attributes this app uses are listed.
 */
interface ModelViewerAttributes extends HTMLAttributes<HTMLElement> {
  src?: string;
  alt?: string;
  poster?: string;
  loading?: "auto" | "lazy" | "eager";
  reveal?: "auto" | "manual";
  ar?: boolean;
  "ar-modes"?: string;
  "ios-src"?: string;
  "ar-scale"?: "fixed" | "auto";
  "ar-placement"?: "floor" | "wall";
  "camera-controls"?: boolean;
  "auto-rotate"?: boolean;
  "camera-orbit"?: string;
  "camera-target"?: string;
  "field-of-view"?: string;
  "interaction-prompt"?: "auto" | "none" | "when-focused";
  "touch-action"?: string;
  "shadow-intensity"?: string;
  "shadow-softness"?: string;
  exposure?: string;
  "tone-mapping"?: "neutral" | "agx" | "commerce" | "aces";
  "environment-image"?: string;
  "skybox-image"?: string;
}

declare module "react" {
  namespace JSX {
    interface IntrinsicElements {
      "model-viewer": DetailedHTMLProps<ModelViewerAttributes, HTMLElement>;
    }
  }
}
