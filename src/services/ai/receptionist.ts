import "server-only";
import type Anthropic from "@anthropic-ai/sdk";
import { createMessage, modelOptions, type CreateMessage } from "@/lib/anthropic/client";
import { env } from "@/lib/env";
import { log } from "@/lib/logger";
import type { Business } from "@/types";
import { systemPrompt, timeContext } from "./prompt";
import { toolResultBlock } from "./history";
import { executeTool, toolDefinitions, type ToolContext, type ToolResult } from "./tools";

export const MAX_TOOL_ITERATIONS = 6;
const MAX_CALLS_PER_TURN = 4;

export const FALLBACK_REPLY =
  "Sorry, I'm having trouble finishing that right now. Could you try again in a moment, or contact us directly?";

export interface ReceptionistDeps {
  create?: CreateMessage;
  /** Persists text the model wrote this turn. */
  onText: (text: string) => Promise<void>;
  /** Persists a tool call immediately, so a crash cannot lose a completed action. */
  onTool: (call: { id: string; name: string; input: unknown; result: ToolResult }) => Promise<void>;
  deadline?: number;
}

/** Controlled tool loop: bounded iterations, validated tools, every outcome persisted. */
export async function runReceptionist(
  business: Business,
  history: Anthropic.Beta.Messages.BetaMessageParam[],
  ctx: ToolContext,
  deps: ReceptionistDeps,
): Promise<void> {
  const model = env().ANTHROPIC_MODEL;
  const create = deps.create ?? createMessage;
  const deadline = deps.deadline ?? Date.now() + 90_000;
  const messages = [...history];
  const system: Anthropic.Beta.Messages.BetaTextBlockParam[] = [
    { type: "text", text: systemPrompt(business), cache_control: { type: "ephemeral" } },
    { type: "text", text: timeContext(business) },
  ];

  let spoke = false;
  for (let i = 0; i <= MAX_TOOL_ITERATIONS; i++) {
    // The last pass may only talk, so the customer always gets an answer based on real results.
    const final = i === MAX_TOOL_ITERATIONS || Date.now() > deadline - 45_000;
    const res = await create({
      model,
      max_tokens: 8000,
      system,
      tools: toolDefinitions,
      messages,
      ...(final ? { tool_choice: { type: "none" as const } } : {}),
      ...modelOptions(model),
    });
    log.info("ai.call", {
      conversationId: ctx.conversationId,
      model: res.model,
      stop: res.stop_reason,
      input: res.usage.input_tokens,
      output: res.usage.output_tokens,
      cached: res.usage.cache_read_input_tokens,
    });

    if (res.stop_reason === "refusal") break;

    const text = res.content.flatMap((b) => (b.type === "text" ? [b.text] : [])).join("\n").trim();
    const calls = res.content.filter((b): b is Anthropic.Beta.Messages.BetaToolUseBlock => b.type === "tool_use");
    const runTools = res.stop_reason === "tool_use" && calls.length > 0 && !final;

    if (text) {
      await deps.onText(text);
      // Text beside a tool call is only a lead-in ("let me check"), not the answer.
      spoke = !runTools;
    }
    if (!runTools) break;

    messages.push({ role: "assistant", content: res.content as Anthropic.Beta.Messages.BetaContentBlockParam[] });
    const results: Anthropic.Beta.Messages.BetaToolResultBlockParam[] = [];
    for (const [n, call] of calls.entries()) {
      const result: ToolResult =
        n < MAX_CALLS_PER_TURN
          ? await executeTool(call.name, call.input, ctx)
          : { ok: false, error: "too_many_calls", message: "Too many actions at once." };
      await deps.onTool({ id: call.id, name: call.name, input: call.input, result });
      results.push(toolResultBlock(call.id, result));
    }
    messages.push({ role: "user", content: results });
  }
  if (!spoke) await deps.onText(FALLBACK_REPLY);
}
