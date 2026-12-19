import type { NextRequest } from "next/server";

import { updateSession } from "@/lib/supabase/proxy-session";

export async function proxy(request: NextRequest) {
  return updateSession(request);
}

export const config = {
  // Skip static assets, image optimisation and public pages (/p, /embed, /api/share, /embed.js: anonymous
  // visitors, often inside other websites, no session to refresh); everything else needs a fresh session.
  matcher: ["/((?!_next/static|_next/image|favicon.ico|p/|kit/|embed/|embed\\.js|api/share/|.*\\.(?:svg|png|jpg|jpeg|gif|webp|ico|glb|gltf|hdr|usdz)$).*)"],
};
