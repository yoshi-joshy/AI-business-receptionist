import type { SupabaseClient } from "@supabase/supabase-js";
import type { Database } from "./database";

export type Db = SupabaseClient<Database>;
type Row<T extends keyof Database["public"]["Tables"]> = Database["public"]["Tables"][T]["Row"];
export type Business = Row<"businesses">;
export type Service = Row<"services">;
export type Lead = Row<"leads">;
export type Appointment = Row<"appointments">;
export type Profile = Row<"profiles">;
export type Message = Row<"messages">;

export const LEAD_STATUSES = ["new", "contacted", "qualified", "quoted", "converted", "lost"] as const;
export type LeadStatus = (typeof LEAD_STATUSES)[number];
export const APPOINTMENT_STATUSES = ["requested", "confirmed", "completed", "cancelled"] as const;
export type AppointmentStatus = (typeof APPOINTMENT_STATUSES)[number];

/** Confirmation derived from a successful database result, never from model text. */
export interface Receipt {
  type: "lead" | "appointment";
  reference: string;
  status: string;
  detail?: string;
}
export interface ChatMessage {
  id: string;
  role: "user" | "assistant";
  content: string;
  createdAt: string;
  receipts?: Receipt[];
  /** Appointment times the database returned for this reply. */
  times?: string[];
}
