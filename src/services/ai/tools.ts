import "server-only";
import type Anthropic from "@anthropic-ai/sdk";
import { createHash } from "node:crypto";
import { DateTime } from "luxon";
import { z } from "zod";
import { AppError } from "@/lib/errors";
import { log } from "@/lib/logger";
import { durationLabel, priceLabel, reference } from "@/lib/utils/format";
import { formatLong } from "@/lib/utils/time";
import { isoDate, isoDateTime, leadInput, uuid } from "@/lib/validation";
import { bookAppointment } from "@/services/appointments";
import { findSlots } from "@/services/availability";
import { listActiveServices } from "@/services/business";
import { createLead } from "@/services/leads";
import type { Business, Db } from "@/types";

export interface ToolContext {
  db: Db;
  business: Business;
  conversationId: string;
  /** Everything the customer has typed, used to reject invented contact details. */
  customerText: string[];
}
export type ToolResult = { ok: true; [k: string]: unknown } | { ok: false; error: string; message: string };

interface ToolDef<S extends z.ZodType> {
  description: string;
  schema: S;
  run: (input: z.infer<S>, ctx: ToolContext) => Promise<ToolResult>;
}
const define = <S extends z.ZodType>(d: ToolDef<S>) => d;

const digits = (s: string) => s.replace(/\D/g, "");

/** Contact details must have been typed by the customer; the model may not make them up. */
export function verifyCustomerDetails(input: { customer_name: string; email: string; phone: string }, text: string[]): string | null {
  const all = text.join("\n").toLowerCase();
  if (!all.includes(input.email.toLowerCase())) return "The email address has not been given by the customer. Ask them to type it.";
  const tail = digits(input.phone).slice(-6);
  if (!text.some((t) => digits(t).includes(tail))) return "The phone number has not been given by the customer. Ask them to type it.";
  const words = input.customer_name.toLowerCase().split(/\s+/).filter(Boolean);
  if (!words.some((w) => all.includes(w))) return "The customer has not given their name. Ask for it.";
  return null;
}

export const tools = {
  get_services: define({
    description:
      "List the services this business currently offers, with prices and durations. Call this before answering any question about services or pricing, and to obtain service_id values.",
    schema: z.object({}),
    run: async (_input, { db, business }) => {
      const services = await listActiveServices(db, business.id);
      return {
        ok: true,
        services: services.map((s) => ({
          service_id: s.id,
          name: s.name,
          description: s.description,
          price: priceLabel(s.price_from, s.price_to),
          estimated_duration: durationLabel(s.estimated_duration),
        })),
      };
    },
  }),

  create_lead: define({
    description:
      "Save the customer's enquiry. Call once you have their name, email, phone and a description of the work, all given by the customer. Only tell the customer it was submitted if the result has ok: true. Returns lead_id, needed for booking.",
    schema: z.object({
      ...leadInput.shape,
      service_id: uuid.nullish().describe("From get_services. Omit if no listed service matches."),
      address: leadInput.shape.address.describe("Job address, only if relevant to the work."),
      qualification: leadInput.shape.qualification.describe("Short key/value facts, e.g. urgency, property_type, issue_started."),
    }),
    run: async (input, { db, business, conversationId, customerText }) => {
      const problem = verifyCustomerDetails(input, customerText);
      if (problem) return { ok: false, error: "unverified_details", message: problem };
      // One enquiry per conversation and service, however many times the model or network retries.
      const key = "chat:" + createHash("sha256").update(`${conversationId}:${input.service_id ?? "none"}`).digest("hex");
      const r = await createLead(db, business.id, input, { idempotencyKey: key, source: "ai_chat", conversationId });
      return { ok: true, lead_id: r.leadId, already_submitted: r.duplicate, reference: reference(r.leadId) };
    },
  }),

  check_availability: define({
    description:
      "Get real open appointment times for a service on a date. Never offer a time that did not come from this tool. If the date is full, next_available lists the closest alternatives.",
    schema: z.object({
      service_id: uuid,
      date: isoDate.describe("Requested date in the business timezone, YYYY-MM-DD"),
      preferred_time: z
        .string()
        .regex(/^(morning|afternoon|evening|any|([01]\d|2[0-3]):[0-5]\d)$/)
        .optional()
        .describe("morning, afternoon, evening, any, or HH:MM (24h)"),
      estimated_duration: z.number().int().min(15).max(720).optional().describe("Minutes. The service's configured duration is used for booking."),
    }),
    run: async (input, { db, business }) => {
      const r = await findSlots(db, business, { serviceId: input.service_id, date: input.date, preferred: input.preferred_time });
      return {
        ok: true,
        timezone: business.timezone,
        duration_minutes: r.durationMinutes,
        requested_date: input.date,
        matches_preference: r.matchesPreference,
        slots: r.slots,
        next_available: r.alternatives,
      };
    },
  }),

  book_appointment: define({
    description:
      "Book a slot returned by check_availability, after the customer has clearly chosen it and create_lead has succeeded. status 'requested' means the slot is held and the team will confirm; 'confirmed' means it is confirmed. Only tell the customer it is booked if ok is true.",
    schema: z.object({
      lead_id: uuid,
      service_id: uuid,
      start: isoDateTime.describe("Exact start value of the chosen slot"),
      end: isoDateTime.describe("Exact end value of the chosen slot"),
    }),
    run: async (input, { db, business, conversationId }) => {
      const r = await bookAppointment(db, business.id, { leadId: input.lead_id, serviceId: input.service_id, start: input.start, end: input.end, conversationId });
      return {
        ok: true,
        appointment_id: r.id,
        status: r.status,
        already_booked: r.duplicate,
        reference: reference(r.id),
        when: formatLong(DateTime.fromISO(input.start).toISO()!, business.timezone),
      };
    },
  }),
};

export type ToolName = keyof typeof tools;

export const toolDefinitions: Anthropic.Beta.Messages.BetaTool[] = Object.entries(tools).map(([name, t]) => {
  const schema = z.toJSONSchema(t.schema, { io: "input", unrepresentable: "any" });
  delete schema.$schema;
  return { name, description: t.description, input_schema: schema as Anthropic.Beta.Messages.BetaTool.InputSchema };
});

/** Validates arguments, runs the tool, and converts every failure into a safe result. */
export async function executeTool(name: string, input: unknown, ctx: ToolContext): Promise<ToolResult> {
  if (!Object.hasOwn(tools, name)) return { ok: false, error: "unknown_tool", message: "That tool does not exist." };
  const tool = tools[name as ToolName] as ToolDef<z.ZodType>;
  const parsed = tool.schema.safeParse(input);
  if (!parsed.success) {
    const message = parsed.error.issues.slice(0, 5).map((i) => `${i.path.join(".") || "input"}: ${i.message}`).join("; ");
    return { ok: false, error: "invalid_arguments", message };
  }
  try {
    const result = await tool.run(parsed.data, ctx);
    log.info("ai.tool", { tool: name, ok: result.ok, conversationId: ctx.conversationId });
    return result;
  } catch (e) {
    if (e instanceof AppError && e.status < 500) return { ok: false, error: e.code, message: e.message };
    log.error("ai.tool_failed", { tool: name, conversationId: ctx.conversationId, error: e, details: e instanceof AppError ? e.details : undefined });
    return { ok: false, error: "temporarily_unavailable", message: "This could not be completed because of a temporary problem. Nothing was saved." };
  }
}
