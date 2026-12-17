import Anthropic from "@anthropic-ai/sdk";
import { betaZodOutputFormat } from "@anthropic-ai/sdk/helpers/beta/zod";
import type { SupabaseClient } from "@supabase/supabase-js";

import {
  AI_MATERIALS_FEATURE,
  aiMaterialsOutputSchema,
  aiMaterialsRequestSchema,
  sanitizeAiMaterials,
  type AiMaterialsResponse,
} from "@/lib/ai/materials";
import { buildMaterialsUserText, MATERIALS_SYSTEM_PROMPT } from "@/lib/ai/material-prompt";
import { env } from "@/lib/env";
import { createServerSupabase } from "@/lib/supabase/server";

/**
 * POST /api/ai/materials
 *
 * Suggests PBR material values for a model from a viewport screenshot and a
 * plain-language request. The model key stays on the server; every call is
 * checked against the user's monthly allowance in the database and recorded.
 */

const MODEL = "claude-opus-5-5";

/** The model can take a while to look at the image and reason about the parts. */
export const maxDuration = 120;

function fail(status: number, code: string, message: string) {
  return Response.json({ error: { code, message } }, { status });
}

interface Reservation {
  supabase: SupabaseClient;
  eventId: number;
  remaining: number;
}

export async function POST(request: Request) {
  // --- Who is asking -------------------------------------------------------------
  let reservation: Reservation | null = null;
  let supabase: SupabaseClient | null = null;

  if (env.backend === "supabase") {
    supabase = await createServerSupabase();
    const { data, error } = await supabase.auth.getUser();
    if (error || !data.user) return fail(401, "not_authenticated", "Sign in to use the assistant.");
  } else if (process.env.NODE_ENV === "production") {
    // Local mode has no accounts to meter, so AI is development-only there.
    return fail(403, "forbidden", "The assistant needs the Supabase backend.");
  }

  // --- What they asked ---------------------------------------------------------------
  let body: unknown;
  try {
    body = await request.json();
  } catch {
    return fail(400, "invalid_input", "The request could not be read.");
  }
  const parsed = aiMaterialsRequestSchema.safeParse(body);
  if (!parsed.success) {
    return fail(400, "invalid_input", parsed.error.issues[0]?.message ?? "The request is not valid.");
  }
  const input = parsed.data;

  // --- Allowance -----------------------------------------------------------------------
  if (supabase) {
    const { data, error } = await supabase.rpc("reserve_ai_credit", {
      p_feature: AI_MATERIALS_FEATURE,
      p_project_id: input.projectId,
      p_subject_id: input.productId,
      p_subject: input.productName ?? null,
    });
    if (error) {
      if (error.message.includes("account_suspended")) return fail(403, "suspended", "This account is suspended.");
      console.error("[ai/materials] reserve failed", error);
      return fail(500, "unknown", "The assistant is unavailable right now.");
    }
    const allowance = data as { allowed: boolean; eventId?: number; remaining: number; limit: number };
    if (!allowance.allowed || allowance.eventId === undefined) {
      return fail(
        429,
        "limit_reached",
        `You've used all ${allowance.limit} assistant requests for this month. They reset on the 1st.`,
      );
    }
    reservation = { supabase, eventId: allowance.eventId, remaining: allowance.remaining };
  }

  const release = async () => {
    if (!reservation) return;
    const { error } = await reservation.supabase.rpc("release_ai_credit", { p_event_id: reservation.eventId });
    if (error) console.error("[ai/materials] release failed", error);
  };

  // --- Ask the model -----------------------------------------------------------------
  try {
    // Credentials: ANTHROPIC_API_KEY on the server (or an `ant auth login` profile in development).
    const client = new Anthropic();
    const imageData = input.image.slice(input.image.indexOf(",") + 1);

    const response = await client.beta.messages.parse({
      model: MODEL,
      max_tokens: 16000,
      // If a safety classifier declines, the API retries on a fallback model in the same call.
      betas: ["server-side-fallback-2026-07-01"],
      fallbacks: "default",
      output_config: {
        effort: "medium",
        format: betaZodOutputFormat(aiMaterialsOutputSchema),
      },
      system: MATERIALS_SYSTEM_PROMPT,
      messages: [
        {
          role: "user",
          content: [
            { type: "image", source: { type: "base64", media_type: "image/jpeg", data: imageData } },
            { type: "text", text: buildMaterialsUserText(input) },
          ],
        },
      ],
    });

    if (response.stop_reason === "refusal") {
      await release();
      return fail(422, "refused", "The AI couldn't help with that request. Try describing it differently.");
    }
    if (response.stop_reason === "max_tokens" || !response.parsed_output) {
      await release();
      console.error("[ai/materials] no usable output", response.stop_reason);
      return fail(502, "unknown", "The AI's answer was incomplete. Please try again.");
    }

    const result = sanitizeAiMaterials(response.parsed_output, input);

    if (reservation) {
      const { error } = await reservation.supabase.rpc("complete_ai_credit", {
        p_event_id: reservation.eventId,
        p_metadata: {
          model: response.model,
          inputTokens: response.usage.input_tokens,
          outputTokens: response.usage.output_tokens,
          changed: result.changes.length,
          scene: result.scene ? Object.keys(result.scene) : [],
        },
      });
      if (error) console.error("[ai/materials] complete failed", error);
    }

    const payload: AiMaterialsResponse = { ...result, remaining: reservation ? reservation.remaining : null };
    return Response.json(payload);
  } catch (error) {
    await release();
    if (error instanceof Anthropic.AuthenticationError || error instanceof Anthropic.PermissionDeniedError) {
      console.error("[ai/materials] model credentials rejected", error.message);
      return fail(503, "ai_not_configured", "AI isn't set up on this server yet.");
    }
    if (error instanceof Anthropic.RateLimitError || error instanceof Anthropic.InternalServerError) {
      return fail(503, "ai_busy", "The AI is busy right now. Please try again in a minute.");
    }
    if (error instanceof Anthropic.APIConnectionError) {
      return fail(503, "network", "Couldn't reach the AI service. Please try again.");
    }
    if (error instanceof Anthropic.APIError) {
      console.error("[ai/materials] API error", error.status, error.message);
      return fail(502, "unknown", "The AI request failed. Please try again.");
    }
    // Most often: no API key or login configured at all.
    console.error("[ai/materials] unexpected error", error);
    const message = error instanceof Error && /api.?key|credential|auth/i.test(error.message)
      ? "AI isn't set up on this server yet."
      : "Something went wrong with the AI request.";
    return fail(503, "ai_not_configured", message);
  }
}
