import { z } from "zod";
import { APPOINTMENT_STATUSES, LEAD_STATUSES } from "@/types";

const noLinks = (v: string) => !/https?:|www\.|\/\/|[<>]/i.test(v);

export const uuid = z.guid();
export const email = z.string().trim().toLowerCase().max(254).pipe(z.email());
export const phone = z
  .string()
  .trim()
  .max(40)
  .regex(/^\+?[\d\s().-]+$/, "Enter a valid phone number")
  .refine((v) => {
    const n = v.replace(/\D/g, "").length;
    return n >= 6 && n <= 15;
  }, "Enter a valid phone number");
export const isoDate = z.iso.date();
export const isoDateTime = z.iso.datetime({ offset: true });

export const leadInput = z.object({
  customer_name: z.string().trim().min(1).max(120).refine(noLinks, "Enter a valid name"),
  email,
  phone,
  service_id: uuid.nullish(),
  description: z.string().trim().min(3).max(4000),
  address: z.string().trim().max(400).nullish(),
  qualification: z
    .record(z.string().min(1).max(60), z.union([z.string().max(500), z.number(), z.boolean()]))
    .refine((v) => Object.keys(v).length <= 20, "Too many fields")
    .nullish(),
});
export type LeadInput = z.infer<typeof leadInput>;

export const chatPost = z.object({
  business: z.string().min(2).max(60).optional(),
  message: z.string().trim().min(1, "Type a message").max(2000, "Message is too long"),
  clientMessageId: z.uuid(),
});

export const leadPatch = z.object({ status: z.enum(LEAD_STATUSES) }).strict();
export const noteInput = z.object({ content: z.string().trim().min(1).max(4000) }).strict();

export const leadQuery = z.object({
  q: z.string().trim().max(100).optional().catch(undefined),
  status: z.enum(LEAD_STATUSES).optional().catch(undefined),
  service: uuid.optional().catch(undefined),
  sort: z.enum(["newest", "oldest"]).catch("newest"),
  page: z.coerce.number().int().min(1).max(10_000).catch(1),
});
export type LeadQuery = z.infer<typeof leadQuery>;

export const appointmentQuery = z.object({
  status: z.enum(APPOINTMENT_STATUSES).optional(),
  from: isoDateTime.optional(),
  to: isoDateTime.optional(),
  lead: uuid.optional(),
});
export const appointmentCreate = z
  .object({ lead_id: uuid, service_id: uuid, start: isoDateTime, end: isoDateTime, notes: z.string().trim().max(4000).optional() })
  .strict();
export const appointmentPatch = z
  .object({ status: z.enum(["confirmed", "completed", "cancelled"]).optional(), notes: z.string().trim().max(4000).optional() })
  .strict()
  .refine((v) => v.status !== undefined || v.notes !== undefined, "Nothing to update");
export const availabilityQuery = z.object({ date: isoDate, service_id: uuid });

const price = z.number().min(0).max(99_999_999).nullable();
export const serviceFields = z
  .object({
    name: z.string().trim().min(1, "Enter a name").max(120),
    description: z.string().trim().max(2000),
    price_from: price,
    price_to: price,
    estimated_duration: z.number().int().min(15, "At least 15 minutes").max(720, "At most 12 hours"),
    active: z.boolean(),
  })
  .strict();
const priceOrder = (v: { price_from?: number | null; price_to?: number | null }) =>
  v.price_from == null || v.price_to == null || v.price_to >= v.price_from;
const priceIssue = { message: "Maximum price must be at least the minimum", path: ["price_to"] };
export const serviceInput = serviceFields.refine(priceOrder, priceIssue);
export const servicePatch = serviceFields.partial().refine(priceOrder, priceIssue);
export type ServiceInput = z.infer<typeof serviceInput>;

const hhmm = z.string().regex(/^([01]\d|2[0-3]):[0-5]\d$/, "Use HH:MM");
const interval = z.object({ open: hhmm, close: hhmm }).refine((v) => v.open < v.close, "Closing time must be after opening time");
export const DAYS = ["mon", "tue", "wed", "thu", "fri", "sat", "sun"] as const;
export const businessHours = z.object(
  Object.fromEntries(DAYS.map((d) => [d, z.array(interval).max(4)])) as Record<(typeof DAYS)[number], z.ZodArray<typeof interval>>,
);
export type BusinessHours = z.infer<typeof businessHours>;

const timezone = z.string().refine((tz) => {
  try {
    new Intl.DateTimeFormat("en", { timeZone: tz });
    return true;
  } catch {
    return false;
  }
}, "Unknown timezone");

export const settingsInput = z
  .object({
    name: z.string().trim().min(1, "Enter a name").max(120),
    description: z.string().trim().max(2000),
    email: email.nullable(),
    phone: z.string().trim().max(40).nullable(),
    timezone,
    address: z.string().trim().max(400).nullable(),
    business_hours: businessHours,
    booking_mode: z.enum(["request", "instant"]),
    slot_interval_minutes: z.number().int().min(5).max(240),
    buffer_minutes: z.number().int().min(0).max(240),
    min_notice_minutes: z.number().int().min(0).max(43_200),
    max_advance_days: z.number().int().min(1).max(365),
    closed_dates: z.array(isoDate).max(366),
  })
  .strict();
export type SettingsInput = z.infer<typeof settingsInput>;

export const onboardingInput = z
  .object({ business_name: z.string().trim().min(1, "Enter a name").max(120), full_name: z.string().trim().min(1, "Enter your name").max(120), timezone })
  .strict();
export const inviteInput = z.object({ email, full_name: z.string().trim().min(1, "Enter a name").max(120) }).strict();
export const password = z.string().min(10, "Use at least 10 characters").max(72);

export const inboundWebhook = z.discriminatedUnion("type", [
  z.object({ event_id: z.string().min(8).max(200), type: z.literal("followup.send"), lead_id: uuid }).strict(),
  z.object({ event_id: z.string().min(8).max(200), type: z.literal("outbox.dispatch") }).strict(),
]);

const customer = { lead_id: uuid, customer_name: z.string(), email: z.string(), phone: z.string(), service_name: z.string().nullable(), service_id: uuid.nullable() };
const appointmentData = z.object({ ...customer, appointment_id: uuid, scheduled_start: z.string(), scheduled_end: z.string() });
const envelope = {
  event_id: uuid,
  occurred_at: z.string(),
  business: z.object({ id: uuid, name: z.string(), timezone: z.string(), email: z.string().nullable() }),
};
export const outboundEvent = z.discriminatedUnion("event_type", [
  z.object({ ...envelope, event_type: z.literal("lead.created"), data: z.object({ ...customer, description: z.string(), address: z.string().nullable(), source: z.string() }) }),
  z.object({ ...envelope, event_type: z.literal("appointment.requested"), data: appointmentData }),
  z.object({ ...envelope, event_type: z.literal("appointment.confirmed"), data: appointmentData }),
  z.object({ ...envelope, event_type: z.literal("appointment.cancelled"), data: appointmentData }),
]);
export type OutboundEvent = z.infer<typeof outboundEvent>;
