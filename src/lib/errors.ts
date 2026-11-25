export class AppError extends Error {
  constructor(
    readonly code: string,
    readonly status: number,
    message: string,
    readonly details?: unknown,
  ) {
    super(message);
    this.name = "AppError";
  }
}

export const notFound = (what = "Record") => new AppError("not_found", 404, `${what} not found.`);
export const unauthorized = () => new AppError("unauthorized", 401, "Please sign in.");
export const forbidden = () => new AppError("forbidden", 403, "You do not have permission to do that.");

/** Codes raised by database functions -> safe, user-facing errors. */
const DB_CODES: Record<string, [number, string]> = {
  not_authenticated: [401, "Please sign in."],
  email_not_confirmed: [403, "Confirm your email address first."],
  profile_exists: [409, "Your account already belongs to a business."],
  forbidden: [403, "You do not have permission to do that."],
  business_not_found: [404, "Business not found."],
  conversation_not_found: [404, "Conversation not found."],
  service_not_found: [422, "That service is not available."],
  lead_not_found: [422, "That enquiry was not found. Submit the enquiry first."],
  appointment_not_found: [404, "Appointment not found."],
  invalid_transition: [409, "That status change is not allowed."],
  invalid_duration: [422, "The duration is not valid."],
  invalid_range: [422, "The start and end times are not valid."],
  duration_too_short: [422, "The slot is shorter than this service needs."],
  duration_too_long: [422, "The slot is longer than this service needs."],
  lead_already_booked: [409, "This enquiry already has an upcoming appointment."],
  too_soon: [409, "That time is too soon. Please choose a later time."],
  too_far_ahead: [409, "That date is too far ahead to book."],
  closed: [409, "The business is closed on that date."],
  outside_hours: [409, "That time is outside business hours."],
  slot_taken: [409, "That time is no longer available."],
  email_in_progress: [409, "Already being sent."],
};

interface DbError {
  code?: string;
  message: string;
}

/** Converts a Supabase error to AppError without leaking internals. */
export function fromDb(error: DbError): AppError {
  const known = DB_CODES[error.message];
  if (known) return new AppError(error.message, known[0], known[1]);
  if (error.code === "23505") return new AppError("conflict", 409, "That already exists.");
  if (error.code === "23503") return new AppError("in_use", 409, "That record is still in use.");
  if (error.code === "23514" || error.code === "22P02") return new AppError("invalid_input", 422, "Some values are not valid.");
  if (error.code === "42501") return forbidden();
  if (error.code === "PGRST116") return notFound();
  // Missing table or function: this Supabase project has not had the migrations applied.
  if (error.code === "PGRST205" || error.code === "PGRST202" || error.code === "42P01") {
    return new AppError("database_not_ready", 503, "The database is not set up yet. Apply the Supabase migrations (see README).", error.message);
  }
  return new AppError("internal_error", 500, "Something went wrong.", error.message);
}
