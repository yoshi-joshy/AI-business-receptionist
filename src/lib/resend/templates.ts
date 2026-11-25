import { formatLong } from "@/lib/utils/time";

export interface Email {
  subject: string;
  html: string;
  text: string;
}
interface Biz {
  name: string;
  phone: string | null;
  email: string | null;
  timezone: string;
}
interface Person {
  customer_name: string;
}
interface Appt extends Person {
  service_name: string | null;
  scheduled_start: string;
}

export const escapeHtml = (s: string) =>
  s.replace(/[&<>"']/g, (c) => ({ "&": "&amp;", "<": "&lt;", ">": "&gt;", '"': "&quot;", "'": "&#39;" })[c]!);
const oneLine = (s: string) => s.replace(/[\r\n]+/g, " ").slice(0, 150);

interface Content {
  subject: string;
  heading: string;
  paragraphs: string[];
  rows?: [string, string | null | undefined][];
  link?: { href: string; label: string };
}

/** Shared layout; every value is escaped here, so templates pass plain text. */
function render(biz: Biz, c: Content): Email {
  const rows = (c.rows ?? []).filter((r): r is [string, string] => Boolean(r[1]));
  const contact = [biz.phone, biz.email].filter(Boolean).join(" | ");
  const html = `<!doctype html><html><body style="margin:0;background:#f5f5f4;font-family:-apple-system,Segoe UI,Arial,sans-serif;color:#1c1917">
<table role="presentation" width="100%" cellpadding="0" cellspacing="0"><tr><td align="center" style="padding:24px">
<table role="presentation" width="560" cellpadding="0" cellspacing="0" style="max-width:560px;width:100%;background:#fff;border:1px solid #e7e5e4;border-radius:6px"><tr><td style="padding:28px">
<h1 style="font-size:19px;margin:0 0 16px">${escapeHtml(c.heading)}</h1>
${c.paragraphs.map((p) => `<p style="font-size:15px;line-height:1.55;margin:0 0 14px">${escapeHtml(p)}</p>`).join("\n")}
${rows.length ? `<table role="presentation" width="100%" style="font-size:14px;border-top:1px solid #e7e5e4;margin:6px 0 14px">${rows.map(([k, v]) => `<tr><td style="padding:8px 12px 8px 0;color:#78716c;vertical-align:top;width:110px">${escapeHtml(k)}</td><td style="padding:8px 0;white-space:pre-wrap">${escapeHtml(v)}</td></tr>`).join("")}</table>` : ""}
${c.link ? `<p><a href="${escapeHtml(c.link.href)}" style="color:#0f5c4c">${escapeHtml(c.link.label)}</a></p>` : ""}
<p style="font-size:13px;color:#78716c;margin:20px 0 0">${escapeHtml(biz.name)}${contact ? `<br>${escapeHtml(contact)}` : ""}</p>
</td></tr></table></td></tr></table></body></html>`;
  const text = [c.heading, ...c.paragraphs, ...rows.map(([k, v]) => `${k}: ${v}`), c.link ? `${c.link.label}: ${c.link.href}` : "", biz.name, contact]
    .filter(Boolean).join("\n\n");
  return { subject: oneLine(c.subject), html, text };
}

const hi = (p: Person) => `Hi ${p.customer_name.split(/\s+/)[0]},`;
const contactUs = (b: Biz) => `If you need to change anything, reply to this email${b.phone ? ` or call ${b.phone}` : ""}.`;

export const templates = {
  ownerNewLead: (b: Biz, d: Person & { email: string; phone: string; description: string; address: string | null; service_name: string | null }, url: string) =>
    render(b, {
      subject: `New enquiry from ${d.customer_name}`, heading: "New enquiry", paragraphs: ["A customer has submitted an enquiry through your website chat."],
      rows: [["Name", d.customer_name], ["Email", d.email], ["Phone", d.phone], ["Service", d.service_name], ["Address", d.address], ["Details", d.description]],
      link: { href: url, label: "Open in dashboard" },
    }),
  customerEnquiry: (b: Biz, d: Person & { service_name: string | null }) =>
    render(b, {
      subject: `We received your enquiry | ${b.name}`, heading: "Thanks for your enquiry",
      paragraphs: [hi(d), "We have received your enquiry and a member of our team will be in touch soon.", contactUs(b)], rows: [["Service", d.service_name]],
    }),
  ownerAppointment: (b: Biz, d: Appt & { email: string; phone: string }, status: "requested" | "confirmed", url: string) =>
    render(b, {
      subject: `Appointment ${status}: ${d.customer_name}`, heading: status === "requested" ? "Appointment requested" : "New appointment",
      paragraphs: [status === "requested" ? "This time is being held. Please confirm or cancel it." : "This appointment was booked and confirmed automatically."],
      rows: [["Customer", d.customer_name], ["Phone", d.phone], ["Email", d.email], ["Service", d.service_name], ["When", formatLong(d.scheduled_start, b.timezone)]],
      link: { href: url, label: "Open appointments" },
    }),
  customerRequested: (b: Biz, d: Appt) =>
    render(b, {
      subject: `Appointment request received | ${b.name}`, heading: "We are holding your time",
      paragraphs: [hi(d), "We have received your appointment request. We will email you once it is confirmed.", contactUs(b)],
      rows: [["Service", d.service_name], ["When", formatLong(d.scheduled_start, b.timezone)]],
    }),
  customerConfirmed: (b: Biz, d: Appt) =>
    render(b, {
      subject: `Appointment confirmed | ${b.name}`, heading: "Your appointment is confirmed", paragraphs: [hi(d), "We look forward to seeing you.", contactUs(b)],
      rows: [["Service", d.service_name], ["When", formatLong(d.scheduled_start, b.timezone)]],
    }),
  customerCancelled: (b: Biz, d: Appt) =>
    render(b, {
      subject: `Appointment cancelled | ${b.name}`, heading: "Your appointment was cancelled",
      paragraphs: [hi(d), "The appointment below has been cancelled.", `To arrange another time, reply to this email${b.phone ? ` or call ${b.phone}` : ""}.`],
      rows: [["Service", d.service_name], ["When", formatLong(d.scheduled_start, b.timezone)]],
    }),
  customerFollowUp: (b: Biz, d: Person & { service_name: string | null }) =>
    render(b, {
      subject: `Following up on your enquiry | ${b.name}`, heading: "Can we still help?",
      paragraphs: [hi(d), "We wanted to check whether you still need help with your enquiry.", `Reply to this email${b.phone ? ` or call ${b.phone}` : ""} and we will pick it up from there.`],
      rows: [["Service", d.service_name]],
    }),
};
