import type { Metadata } from "next";
import { SettingsForm } from "@/components/dashboard/SettingsForm";
import { InviteForm } from "@/components/dashboard/InviteForm";
import { Avatar, Badge, PageHeader } from "@/components/ui";
import { pageSession } from "@/lib/supabase/session";
import { titleCase } from "@/lib/utils/format";
import { formatDateTime } from "@/lib/utils/time";
import { deliveryHealth, listTeam } from "@/services/business";

export const metadata: Metadata = { title: "Settings" };

export default async function Settings() {
  const { db, business, profile } = await pageSession();
  const owner = profile.role === "owner";
  const [team, deliveries] = await Promise.all([listTeam(db, business.id), owner ? deliveryHealth(db) : []]);
  return (
    <>
      <PageHeader title="Settings" description={owner ? undefined : "Only the owner can change settings."} />
      <div className="grid grid-cols-1 items-start gap-6 lg:grid-cols-[11rem_1fr]">
        <nav aria-label="Settings sections" className="sticky top-6 hidden space-y-0.5 text-sm lg:block">
          {[["details", "Business details"], ["hours", "Opening hours"], ["booking", "Booking rules"], ["team", "Team"], ...(owner ? [["notifications", "Notifications"]] : [])].map(([id, label]) => <a key={id} href={`#${id}`} className="block rounded-md px-2.5 py-1.5 text-ink-2 hover:bg-sunken hover:text-ink">{label}</a>)}
        </nav>
      <div className="min-w-0 space-y-4">
        <SettingsForm business={business} canEdit={owner} timezones={Intl.supportedValuesOf("timeZone")} />
        <section id="team" className="card p-5">
          <h2 className="font-semibold tracking-tight">Team</h2>
          <ul className="mt-3 divide-y divide-line text-sm">
            {team.map((m) => <li key={m.id} className="flex items-center gap-3 py-2.5"><Avatar name={m.full_name || m.email} /><span className="min-w-0 flex-1"><span className="block truncate font-medium">{m.full_name || m.email}</span><span className="block truncate text-ink-3">{m.email}</span></span><Badge value={m.role} /></li>)}
          </ul>
          {owner && <InviteForm />}
        </section>
        {owner && (
          <section id="notifications" className="card overflow-hidden">
            <h2 className="px-5 pt-5 font-semibold tracking-tight">Recent notifications</h2>
            <p className="px-5 pt-1 pb-3 text-sm text-ink-3">Failed deliveries are retried automatically. Skipped means the channel is not configured.</p>
            {deliveries.length > 0 && (
              <div className="overflow-x-auto"><table className="w-full min-w-2xl border-t border-line">
                <thead className="bg-canvas"><tr>{["Event", "Channel", "Status", "Attempts", "Last error", "Created"].map((h) => <th key={h} scope="col" className="th">{h}</th>)}</tr></thead>
                <tbody className="divide-y divide-line">
                  {deliveries.map((d) => (
                    <tr key={d.id}>
                      <td className="td">{titleCase(d.outbox_events.event_type.replace(".", " "))}</td><td className="td">{d.channel === "n8n" ? "n8n" : "Email"}</td>
                      <td className="td"><Badge value={d.status} /></td><td className="td tabular-nums">{d.attempts}</td>
                      <td className="td text-ink-3">{d.last_error}</td><td className="td whitespace-nowrap">{formatDateTime(d.created_at, business.timezone)}</td>
                    </tr>
                  ))}
                </tbody>
              </table></div>
            )}
          </section>
        )}
      </div>
      </div>
    </>
  );
}
