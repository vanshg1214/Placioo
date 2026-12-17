import { Check, Layers, MousePointerClick, ScanLine, Smartphone, Store } from "lucide-react";
import QRCode from "qrcode";

import { APP_NAME, ROUTES } from "@/lib/constants";
import { env } from "@/lib/env";

/**
 * Right-hand panel of the sign-in pages: a picture of what the product does
 * (a 3D product in an AR-ready viewer, a phone QR code, a live link).
 * Illustrative only: no customer names, numbers or quotes.
 */

const FEATURES = [
  { icon: Layers, title: "Studio-grade 3D editor", text: "Lighting, materials and real-world scale." },
  { icon: Smartphone, title: "AR on iPhone & Android", text: "Opens in the browser. No app to install." },
  { icon: Store, title: "Share anywhere", text: "A link, a QR code, or an embed on your own website." },
] as const;

/** An isometric product on a pedestal: the stand-in for a customer's 3D model. */
function ProductIllustration() {
  return (
    <svg viewBox="0 0 400 300" className="h-full w-full" aria-hidden>
      <defs>
        <linearGradient id="sc-top" x1="0" y1="0" x2="1" y2="1">
          <stop offset="0" stopColor="#e4e4e7" />
          <stop offset="1" stopColor="#c4c4cc" />
        </linearGradient>
        <linearGradient id="sc-left" x1="0" y1="0" x2="0" y2="1">
          <stop offset="0" stopColor="#93b4f5" />
          <stop offset="1" stopColor="#2563eb" />
        </linearGradient>
        <linearGradient id="sc-right" x1="0" y1="0" x2="0" y2="1">
          <stop offset="0" stopColor="#1d4ed8" />
          <stop offset="1" stopColor="#172554" />
        </linearGradient>
        <radialGradient id="sc-sphere" cx="0.35" cy="0.3" r="0.75">
          <stop offset="0" stopColor="#ffffff" />
          <stop offset="0.35" stopColor="#ffd2c7" />
          <stop offset="1" stopColor="#ff5a36" />
        </radialGradient>
        <radialGradient id="sc-shadow">
          <stop offset="0" stopColor="#000000" stopOpacity="0.55" />
          <stop offset="1" stopColor="#000000" stopOpacity="0" />
        </radialGradient>
      </defs>

      {/* Floor grid */}
      <g stroke="#ffffff" strokeOpacity="0.06">
        {Array.from({ length: 9 }, (_, i) => (
          <line key={`a${i}`} x1={40 + i * 40} y1="300" x2={200 + (i - 4) * 12} y2="190" />
        ))}
        {[215, 240, 270].map((y) => (
          <line key={y} x1="0" y1={y} x2="400" y2={y} />
        ))}
      </g>

      <ellipse cx="200" cy="246" rx="120" ry="26" fill="url(#sc-shadow)" />

      <g className="animate-showcase-float">
        {/* Rotation path */}
        <ellipse cx="200" cy="120" rx="128" ry="34" fill="none" stroke="#ffffff" strokeOpacity="0.18" strokeDasharray="3 6" />
        <path d="M322 128 l8 -6 l2 10" fill="none" stroke="#ffffff" strokeOpacity="0.4" strokeWidth="1.5" strokeLinecap="round" />

        {/* Pedestal */}
        <path d="M200 120 L270 155 L200 190 L130 155 Z" fill="url(#sc-top)" />
        <path d="M130 155 L200 190 L200 238 L130 203 Z" fill="url(#sc-left)" />
        <path d="M270 155 L200 190 L200 238 L270 203 Z" fill="url(#sc-right)" />
        <path d="M200 120 L270 155 L200 190 L130 155 Z" fill="none" stroke="#ffffff" strokeOpacity="0.35" />

        {/* Product */}
        <ellipse cx="200" cy="152" rx="34" ry="10" fill="#0c0c0e" fillOpacity="0.35" />
        <circle cx="200" cy="114" r="40" fill="url(#sc-sphere)" />
      </g>

      {/* AR placement corners */}
      <g fill="none" stroke="#ff5a36" strokeWidth="2.5" strokeLinecap="round" strokeOpacity="0.9">
        <path d="M108 70 v-16 h16" />
        <path d="M292 70 v-16 h-16" />
        <path d="M108 236 v16 h16" />
        <path d="M292 236 v16 h-16" />
      </g>
    </svg>
  );
}

async function qrSvg(): Promise<string> {
  // Decorative, but scannable: it opens sign-up when the app's address is known.
  const target = env.siteUrl ? `${env.siteUrl}${ROUTES.signup}` : APP_NAME;
  return QRCode.toString(target, { type: "svg", margin: 0, color: { dark: "#0a0a0b", light: "#ffffff" } });
}

export async function AuthShowcase() {
  const qr = await qrSvg();

  return (
    <aside
      aria-hidden
      className="sticky top-[4.75rem] flex h-[calc(100vh-5.5rem)] min-h-[36rem] flex-col justify-between overflow-hidden rounded-[1.25rem] bg-[#0c0c0e] px-12 py-10 text-white ring-1 ring-black/5 xl:px-14 xl:py-12"
    >
      {/* Light and texture */}
      <div className="pointer-events-none absolute inset-0">
        <div className="absolute inset-0 bg-[linear-gradient(to_right,rgba(255,255,255,0.04)_1px,transparent_1px),linear-gradient(to_bottom,rgba(255,255,255,0.04)_1px,transparent_1px)] bg-[size:48px_48px] [mask-image:radial-gradient(ellipse_at_center,black_30%,transparent_75%)]" />
      </div>

      <div className="relative">
        <span className="inline-flex items-center gap-2 rounded-full border border-white/10 bg-white/5 px-3 py-1 text-xs font-medium text-white/80">
          <span className="size-1.5 rounded-full bg-[#ff5a36]" />
          WebAR · no app required
        </span>
        <h2 className="mt-5 max-w-lg text-[1.875rem] leading-[1.15] font-semibold tracking-[-0.02em] text-white xl:text-[2.25rem]">
          Let customers place your products in their room.
        </h2>
        <p className="mt-4 max-w-md text-[0.95rem] leading-relaxed text-white/60 [@media(max-height:840px)]:hidden">
          Upload a GLB, perfect the look in the studio, then share it as a link, a QR code or an AR button on your own website.
        </p>
      </div>

      {/* Product mock-up */}
      <div className="relative mx-auto mt-14 mb-4 w-[clamp(19rem,calc((100vh-34rem)*1.2),28rem)] max-w-full">
        <div className="overflow-hidden rounded-2xl border border-white/10 bg-white/[0.04] shadow-2xl shadow-black/40 backdrop-blur">
          <div className="flex items-center gap-3 border-b border-white/10 px-4 py-3">
            <span className="flex gap-1.5">
              <span className="size-2.5 rounded-full bg-white/15" />
              <span className="size-2.5 rounded-full bg-white/15" />
              <span className="size-2.5 rounded-full bg-white/15" />
            </span>
            <span className="flex-1 truncate rounded-md bg-white/5 px-3 py-1 text-center font-mono text-[0.7rem] text-white/50">
              placioo.com/p/lighting/orb-lamp
            </span>
          </div>

          <div className="relative aspect-[4/3] bg-gradient-to-b from-[#1c1c20] to-[#111113]">
            <ProductIllustration />
            <span className="absolute top-3 left-3 inline-flex items-center gap-1.5 rounded-full bg-black/40 px-2.5 py-1 text-[0.7rem] text-white/80 backdrop-blur">
              <MousePointerClick className="size-3" /> Drag to rotate · 360°
            </span>
            <span className="absolute right-3 bottom-3 inline-flex items-center gap-1.5 rounded-lg bg-[#ff5a36] px-3 py-1.5 text-xs font-semibold text-white shadow-lg shadow-[#ff5a36]/30">
              <ScanLine className="size-3.5" /> View in your room
            </span>
          </div>

          <div className="flex items-center justify-between gap-4 px-5 py-4">
            <div className="min-w-0">
              <p className="truncate text-sm font-semibold text-white">Orb Table Lamp</p>
              <p className="truncate text-xs text-white/50">Brushed coral · 1.4 MB · real-world scale</p>
            </div>
            <span className="inline-flex shrink-0 items-center gap-1 rounded-full bg-emerald-400/10 px-2.5 py-1 text-[0.7rem] font-medium text-emerald-300">
              <Check className="size-3" /> AR ready
            </span>
          </div>
        </div>

        {/* Floating: scan on a phone */}
        <div className="absolute top-[42%] -left-16 hidden w-32 rounded-xl border border-white/10 bg-white p-2.5 text-[#0a0a0b] shadow-2xl shadow-black/50 xl:[@media(min-height:801px)]:block">
          <div className="aspect-square w-full [&>svg]:h-full [&>svg]:w-full" dangerouslySetInnerHTML={{ __html: qr }} />
          <p className="mt-2 text-center text-[0.7rem] leading-tight font-medium">Scan to view in AR</p>
        </div>

        {/* Floating: published */}
        <div className="absolute -top-16 -right-10 hidden items-center gap-2.5 rounded-xl border border-white/10 bg-[#18181b]/90 px-3.5 py-2.5 shadow-2xl shadow-black/50 backdrop-blur xl:flex">
          <span className="relative flex size-2">
            <span className="absolute inline-flex size-full animate-ping rounded-full bg-emerald-400 opacity-60 motion-reduce:animate-none" />
            <span className="relative inline-flex size-2 rounded-full bg-emerald-400" />
          </span>
          <span className="text-xs">
            <span className="font-semibold text-white">Link is live</span>
            <span className="block text-white/50">Embed it on any website</span>
          </span>
        </div>
      </div>

      <ul className="relative grid grid-cols-3 gap-6 border-t border-white/10 pt-7 [@media(max-height:1060px)]:hidden">
        {FEATURES.map(({ icon: Icon, title, text }) => (
          <li key={title}>
            <Icon className="size-5 text-white/70" />
            <p className="mt-3 text-sm font-medium text-white">{title}</p>
            <p className="mt-1 text-xs leading-relaxed text-white/50">{text}</p>
          </li>
        ))}
      </ul>
    </aside>
  );
}
