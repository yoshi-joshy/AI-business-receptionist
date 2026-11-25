import { MapPin, Phone } from "lucide-react";
import { priceLabel, telHref } from "@/lib/utils/format";
import { openingHours } from "@/lib/utils/hours";
import { welcome } from "@/services/ai/prompt";
import { publicBusiness, publicServices } from "@/services/business";
import type { Business } from "@/types";
import { Chat } from "./Chat";

export async function ChatScreen({ business: b }: { business: Business }) {
  const [services, main] = await Promise.all([publicServices(b.id), publicBusiness()]);
  const hours = openingHours(b);
  return (
    <Chat slug={b.slug} home={main?.id === b.id ? "/" : `/b/${b.slug}`} email={b.email} name={b.name} phone={b.phone} welcome={welcome(b.name)}
      suggestions={["What services do you offer?", ...services.slice(0, 2).map((s) => `I need help with ${s.name}`), "When are you available?"]}
      aside={
        <aside aria-label="Business details" className="card hidden w-72 shrink-0 self-start overflow-y-auto p-5 text-sm lg:block lg:max-h-full">
          <p className="flex items-center gap-2 font-medium"><span aria-hidden className={`size-2 rounded-full ${hours.open ? "bg-emerald-600" : "bg-ink-3/50"}`} /> {hours.status}</p>
          <div className="mt-3 space-y-2 text-ink-2">
            {b.phone && <p className="flex gap-2.5"><Phone size={15} aria-hidden className="mt-0.5 shrink-0" /><a className="hover:underline" href={telHref(b.phone)}>{b.phone}</a></p>}
            {b.address && <p className="flex gap-2.5"><MapPin size={15} aria-hidden className="mt-0.5 shrink-0" />{b.address}</p>}
          </div>
          {services.length > 0 && (
            <>
              <h2 className="mt-5 border-t border-line pt-5 font-semibold">Services</h2>
              <ul className="mt-3 space-y-3">{services.map((s) => <li key={s.id}><p>{s.name}</p><p className="text-ink-3">{priceLabel(s.price_from, s.price_to)}</p></li>)}</ul>
            </>
          )}
          <h2 className="mt-5 border-t border-line pt-5 font-semibold">Opening hours</h2>
          <dl className="mt-3 space-y-1.5">{hours.week.map((d) => <div key={d.day} className={`flex justify-between gap-3 ${d.today ? "font-medium" : "text-ink-2"}`}><dt>{d.day.slice(0, 3)}</dt><dd className="text-right">{d.label}</dd></div>)}</dl>
        </aside>
      } />
  );
}
