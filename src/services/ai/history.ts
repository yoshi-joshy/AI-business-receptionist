import type Anthropic from "@anthropic-ai/sdk";
import type { Message } from "@/types";

type Param = Anthropic.Beta.Messages.BetaMessageParam;
type Block = Anthropic.Beta.Messages.BetaContentBlockParam;

export type HistoryRow = Pick<Message, "role" | "content" | "tool_name" | "tool_use_id" | "tool_input" | "tool_result">;

/**
 * Rebuilds API messages from stored rows. Thinking blocks are deliberately not stored, so earlier
 * turns replay as text and tool calls only, which stays valid when the prompt or model changes.
 */
export function toApiMessages(rows: HistoryRow[]): Param[] {
  const out: { role: "user" | "assistant"; content: Block[] }[] = [];
  const add = (role: "user" | "assistant", block: Block) => {
    const last = out[out.length - 1];
    if (last?.role === role) last.content.push(block);
    else out.push({ role, content: [block] });
  };
  for (let i = 0; i < rows.length; i++) {
    const r = rows[i]!;
    if (r.role !== "tool") {
      if (r.content) add(r.role as "user" | "assistant", { type: "text", text: r.content });
      continue;
    }
    // Consecutive tool rows form one assistant tool_use turn followed by one user tool_result turn.
    const group: HistoryRow[] = [];
    while (i < rows.length && rows[i]!.role === "tool") group.push(rows[i++]!);
    i--;
    for (const t of group) add("assistant", { type: "tool_use", id: t.tool_use_id!, name: t.tool_name!, input: t.tool_input ?? {} });
    for (const t of group) add("user", toolResultBlock(t.tool_use_id!, t.tool_result));
  }
  return out;
}

export function toolResultBlock(id: string, result: unknown): Anthropic.Beta.Messages.BetaToolResultBlockParam {
  const failed = typeof result === "object" && result !== null && (result as { ok?: boolean }).ok === false;
  return { type: "tool_result", tool_use_id: id, content: JSON.stringify(result), ...(failed ? { is_error: true } : {}) };
}
