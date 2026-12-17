import Anthropic from "@anthropic-ai/sdk";
import { betaZodOutputFormat } from "@anthropic-ai/sdk/helpers/beta/zod";
import type { SupabaseClient } from "@supabase/supabase-js";

import {
  AI_CATALOGUE_FEATURE,
  aiCatalogueOutputSchema,
  aiCatalogueRequestSchema,
  sanitizeCatalogueDraft,
  type AiCatalogueResponse,
} from "@/lib/ai/catalogue";
import { buildCatalogueUserText, CATALOGUE_SYSTEM_PROMPT } from "@/lib/ai/catalogue-prompt";
import { env } from "@/lib/env";
import { createServerSupabase } from "@/lib/supabase/server";

/**
 * POST /api/ai/catalogue
 *
 * Drafts a project's catalogue page settings from the owner's description.
 * Metered like the editor assistant: each call reserves one of the user's
 * monthly assistant requests and is recorded.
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
  const parsed = aiCatalogueRequestSchema.safeParse(body);
  if (!parsed.success) return fail(400, "invalid_input", parsed.error.issues[0]?.message ?? "The request is not valid.");
  const input = parsed.data;

  // --- Allowance -----------------------------------------------------------------------
  let reservation: { eventId: number; remaining: number } | null = null;
  if (supabase) {
    const { data, error } = await supabase.rpc("reserve_ai_credit", {
      p_feature: AI_CATALOGUE_FEATURE,
      p_project_id: input.projectId,
      p_subject_id: null,
      p_subject: input.projectName.slice(0, 255) || null,
    });
    if (error) {
      if (error.message.includes("account_suspended")) return fail(403, "suspended", "This account is suspended.");
      console.error("[ai/catalogue] reserve failed", error);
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
    if (error) console.error("[ai/catalogue] release failed", error);
  };

  try {
    const client = new Anthropic();
    const response = await client.beta.messages.parse({
      model: MODEL,
      max_tokens: 8000,
      betas: ["server-side-fallback-2026-07-01"],
      fallbacks: "default",
      output_config: { effort: "low", format: betaZodOutputFormat(aiCatalogueOutputSchema) },
      system: CATALOGUE_SYSTEM_PROMPT,
      messages: [{ role: "user", content: buildCatalogueUserText(input) }],
    });

    if (response.stop_reason === "refusal") {
      await release();
      return fail(422, "refused", "The AI couldn't help with that request. Try describing it differently.");
    }
    if (response.stop_reason === "max_tokens" || !response.parsed_output) {
      await release();
      console.error("[ai/catalogue] no usable output", response.stop_reason);
      return fail(502, "unknown", "The AI's answer was incomplete. Please try again.");
    }

    const draft = sanitizeCatalogueDraft(response.parsed_output, input);
    if (supabase && reservation) {
      const { error } = await supabase.rpc("complete_ai_credit", {
        p_event_id: reservation.eventId,
        p_metadata: { model: response.model, inputTokens: response.usage.input_tokens, outputTokens: response.usage.output_tokens, layout: draft.layout },
      });
      if (error) console.error("[ai/catalogue] complete failed", error);
    }

    const payload: AiCatalogueResponse = {
      draft,
      summary: response.parsed_output.summary.trim().slice(0, 300),
      remaining: reservation ? reservation.remaining : null,
    };
    return Response.json(payload);
  } catch (error) {
    await release();
    if (error instanceof Anthropic.AuthenticationError || error instanceof Anthropic.PermissionDeniedError) {
      console.error("[ai/catalogue] model credentials rejected", error.message);
      return fail(503, "ai_not_configured", "AI isn't set up on this server yet.");
    }
    if (error instanceof Anthropic.RateLimitError || error instanceof Anthropic.InternalServerError) {
      return fail(503, "ai_busy", "The AI is busy right now. Please try again in a minute.");
    }
    if (error instanceof Anthropic.APIConnectionError) return fail(503, "network", "Couldn't reach the AI service. Please try again.");
    if (error instanceof Anthropic.APIError) {
      console.error("[ai/catalogue] API error", error.status, error.message);
      return fail(502, "unknown", "The AI request failed. Please try again.");
    }
    console.error("[ai/catalogue] unexpected error", error);
    return fail(503, "ai_not_configured", "AI isn't set up on this server yet.");
  }
}
