import "server-only";
import Anthropic from "@anthropic-ai/sdk";
import { env } from "@/lib/env";
import { AppError } from "@/lib/errors";

export type CreateParams = Anthropic.Beta.Messages.MessageCreateParamsNonStreaming;
export type CreateMessage = (params: CreateParams) => Promise<Anthropic.Beta.Messages.BetaMessage>;

/** Model-specific request options. ANTHROPIC_MODEL is configurable, so gate features by family. */
export function modelOptions(model: string): Partial<CreateParams> {
  const gen5 = /^claude-(opus|sonnet|haiku|fable)-5/.test(model);
  // If a safety classifier declines, the API re-runs the request on another model in the same call.
  const fallback = /^claude-(opus-5|fable-5-[12]|sonnet-5-5)/.test(model);
  return {
    ...(gen5 ? { thinking: { type: "adaptive" as const }, output_config: { effort: "medium" as const } } : {}),
    ...(fallback ? { betas: ["server-side-fallback-2026-07-01"], fallbacks: "default" as const } : {}),
  };
}

export const createMessage: CreateMessage = async (params) => {
  const { ANTHROPIC_API_KEY } = env();
  if (!ANTHROPIC_API_KEY) throw new AppError("ai_unconfigured", 503, "The assistant is not available right now.");
  const client = new Anthropic({ apiKey: ANTHROPIC_API_KEY, timeout: 25_000, maxRetries: 1 });
  return client.beta.messages.create(params);
};
