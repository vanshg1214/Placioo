import Anthropic from "@anthropic-ai/sdk";
import { betaZodOutputFormat } from "@anthropic-ai/sdk/helpers/beta/zod";
import type { SupabaseClient } from "@supabase/supabase-js";

import {
  AI_BRAND_SITE_FEATURE,
  aiBrandSiteOutputSchema,
  aiBrandSiteRequestSchema,
  sanitizeBrandSiteDraft,
  type AiBrandSiteResponse,
} from "@/lib/ai/brand-site";
import { BRAND_SITE_SYSTEM_PROMPT, buildBrandSiteUserText } from "@/lib/ai/brand-site-prompt";
import { env } from "@/lib/env";
import { createServerSupabase } from "@/lib/supabase/server";

/**
 * POST /api/ai/brand-site
 *
 * One message of the brand website chat: returns the website settings with the
 * owner's change applied, and a short reply. Metered like the other assistants:
 * each call reserves one of the user's monthly assistant requests and is recorded.
 */

const MODEL = "claude-opus-5-5";

export const maxDuration = 60;

function fail(status: number, code: string, message: string) {
  return Response.json({ error: { code, message } }, { status });
}

export async function POST(request: Request) {
  let supabase: SupabaseClient | null = null;
  if (env.backend === "supabase") {
    supabase = await createServerSupabase();
    const { data, error } = await supabase.auth.getUser();
    if (error || !data.user) return fail(401, "not_authenticated", "Sign in to use the assistant.");
  } else if (process.env.NODE_ENV === "production") {
    return fail(403, "forbidden", "The assistant needs the Supabase backend.");
  }

  let body: unknown;
  try {
    body = await request.json();
  } catch {
    return fail(400, "invalid_input", "The request could not be read.");
  }
  const parsed = aiBrandSiteRequestSchema.safeParse(body);
  if (!parsed.success) return fail(400, "invalid_input", parsed.error.issues[0]?.message ?? "The request is not valid.");
  const input = parsed.data;

  // --- Allowance -----------------------------------------------------------------------
  let reservation: { eventId: number; remaining: number } | null = null;
  if (supabase) {
    const { data, error } = await supabase.rpc("reserve_ai_credit", {
      p_feature: AI_BRAND_SITE_FEATURE,
      p_project_id: null,
      p_subject_id: null,
      p_subject: input.brand.name.slice(0, 255) || null,
    });
    if (error) {
      if (error.message.includes("account_suspended")) return fail(403, "suspended", "This account is suspended.");
      console.error("[ai/brand-site] reserve failed", error);
      return fail(500, "unknown", "The assistant is unavailable right now.");
    }
    const allowance = data as { allowed: boolean; eventId?: number; remaining: number; limit: number };
    if (!allowance.allowed || allowance.eventId === undefined) {
      return fail(429, "limit_reached", `You've used all ${allowance.limit} assistant requests for this month. They reset on the 1st.`);
    }
    reservation = { eventId: allowance.eventId, remaining: allowance.remaining };
  }

  const release = async () => {
    if (!supabase || !reservation) return;
    const { error } = await supabase.rpc("release_ai_credit", { p_event_id: reservation.eventId });
    if (error) console.error("[ai/brand-site] release failed", error);
  };

  try {
    const client = new Anthropic();
    const response = await client.beta.messages.parse({
      model: MODEL,
      max_tokens: 8000,
      betas: ["server-side-fallback-2026-07-01"],
      fallbacks: "default",
      output_config: { effort: "low", format: betaZodOutputFormat(aiBrandSiteOutputSchema) },
      system: BRAND_SITE_SYSTEM_PROMPT,
      messages: [{ role: "user", content: buildBrandSiteUserText(input) }],
    });

    if (response.stop_reason === "refusal") {
      await release();
      return fail(422, "refused", "The AI couldn't help with that request. Try describing it differently.");
    }
    if (response.stop_reason === "max_tokens" || !response.parsed_output) {
      await release();
      console.error("[ai/brand-site] no usable output", response.stop_reason);
      return fail(502, "unknown", "The AI's answer was incomplete. Please try again.");
    }

    const { draft, inventedContact } = sanitizeBrandSiteDraft(response.parsed_output, input);
    if (supabase && reservation) {
      const { error } = await supabase.rpc("complete_ai_credit", {
        p_event_id: reservation.eventId,
        p_metadata: { model: response.model, inputTokens: response.usage.input_tokens, outputTokens: response.usage.output_tokens, brandId: input.brandId },
      });
      if (error) console.error("[ai/brand-site] complete failed", error);
    }

    let reply = response.parsed_output.reply.trim().slice(0, 500) || "Done.";
    if (inventedContact) reply += " I left some contact details or links as they were: I only use ones you type here, and only ordinary web addresses.";
    const payload: AiBrandSiteResponse = { draft, reply, remaining: reservation ? reservation.remaining : null };
    return Response.json(payload);
  } catch (error) {
    await release();
    if (error instanceof Anthropic.AuthenticationError || error instanceof Anthropic.PermissionDeniedError) {
      console.error("[ai/brand-site] model credentials rejected", error.message);
      return fail(503, "ai_not_configured", "AI isn't set up on this server yet.");
    }
    if (error instanceof Anthropic.RateLimitError || error instanceof Anthropic.InternalServerError) {
      return fail(503, "ai_busy", "The AI is busy right now. Please try again in a minute.");
    }
    if (error instanceof Anthropic.APIConnectionError) return fail(503, "network", "Couldn't reach the AI service. Please try again.");
    if (error instanceof Anthropic.APIError) {
      console.error("[ai/brand-site] API error", error.status, error.message);
      return fail(502, "unknown", "The AI request failed. Please try again.");
    }
    console.error("[ai/brand-site] unexpected error", error);
    return fail(503, "ai_not_configured", "AI isn't set up on this server yet.");
  }
}
