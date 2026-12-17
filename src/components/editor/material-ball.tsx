import { cn } from "@/lib/utils";

interface MaterialBallProps {
  color: string;
  roughness: number;
  metalness: number;
  opacity?: number;
  className?: string;
}

/**
 * A small sphere that previews a finish: the highlight tightens as the surface
 * gets glossier, and metals pick up a darker horizon reflection. Pure CSS, so a
 * list of dozens costs nothing to draw.
 */
export function MaterialBall({ color, roughness, metalness, opacity = 1, className }: MaterialBallProps) {
  const gloss = 1 - Math.min(1, Math.max(0, roughness));
  const metal = Math.min(1, Math.max(0, metalness));

  const spotSize = 10 + roughness * 42; // % of the ball
  const spotAlpha = (metal > 0.5 ? 0.35 : 0.2) + gloss * 0.6;
  const shade = Math.round(38 + metal * 22); // how dark the far side gets

  const layers = [
    `radial-gradient(circle at 34% 28%, rgba(255,255,255,${spotAlpha.toFixed(2)}) 0%, rgba(255,255,255,0) ${spotSize.toFixed(0)}%)`,
    metal > 0.4
      ? `linear-gradient(180deg, transparent 50%, rgba(0,0,0,${(0.28 * metal * (0.4 + gloss * 0.6)).toFixed(2)}) 55%, transparent 72%)`
      : null,
    `radial-gradient(circle at 68% 88%, rgba(255,255,255,${(0.12 + gloss * 0.12).toFixed(2)}) 0%, rgba(255,255,255,0) 34%)`,
    `radial-gradient(circle at 40% 35%, ${color} 0%, color-mix(in oklab, ${color}, black ${shade}%) 100%)`,
  ].filter(Boolean);

  return (
    <span
      aria-hidden
      className={cn("inline-block shrink-0 rounded-full ring-1 ring-black/10 ring-inset", className)}
      style={{ background: layers.join(", "), opacity: Math.max(0.35, opacity) }}
    />
  );
}
