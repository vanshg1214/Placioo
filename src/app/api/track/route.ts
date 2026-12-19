import { createClient } from "@supabase/supabase-js";

import { isBot, trackEventSchema } from "@/lib/analytics/events";
import { env } from "@/lib/env";

/**
 * Counts a product view, 3D interaction or AR start from a public page or the
 * embed script on another website. Stores daily totals only: nothing about the
 * visitor (no cookies, IP address or user agent) is kept.
 *
 * Always answers 204, whatever happened, so it reveals nothing and a counting
 * problem never shows up on anyone's website.
 */
const NO_CONTENT = () =>
  new Response(null, {
    status: 204,
    headers: { "Access-Control-Allow-Origin": "*", "Cache-Control": "no-store" },
  });

export async function POST(request: Request) {
  if (isBot(request.headers.get("user-agent"))) return NO_CONTENT();
  if (env.backend !== "supabase" || !env.supabaseUrl || !env.supabaseAnonKey) return NO_CONTENT();

  const text = await request.text().catch(() => "");
  if (!text || text.length > 1000) return NO_CONTENT();
  let body: unknown;
  try {
    body = JSON.parse(text);
  } catch {
    return NO_CONTENT();
  }
  const event = trackEventSchema.safeParse(body);
  if (!event.success) return NO_CONTENT();

  const supabase = createClient(env.supabaseUrl, env.supabaseAnonKey, {
    auth: { persistSession: false, autoRefreshToken: false, detectSessionInUrl: false },
  });
  const { brand, product, kind, source } = event.data;
  await supabase.rpc("record_product_event", { p_brand: brand, p_product: product, p_kind: kind, p_source: source }).then(
    () => undefined,
    () => undefined,
  );
  return NO_CONTENT();
}

export function OPTIONS() {
  return new Response(null, {
    status: 204,
    headers: {
      "Access-Control-Allow-Origin": "*",
      "Access-Control-Allow-Methods": "POST, OPTIONS",
      "Access-Control-Allow-Headers": "Content-Type",
      "Access-Control-Max-Age": "86400",
    },
  });
}
