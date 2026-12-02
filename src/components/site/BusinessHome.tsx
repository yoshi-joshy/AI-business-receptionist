import { CalendarCheck, Clock, Mail, MapPin, MessageSquareText, Phone, UserRoundCheck } from "lucide-react";
import Link from "next/link";
import { Suspense } from "react";
import { AskButton, OpeningButton, Starter } from "@/components/chat/Starter";
import { durationLabel, initials, priceLabel, telHref } from "@/lib/utils/format";
import { openingHours } from "@/lib/utils/hours";
import { inZone } from "@/lib/utils/time";
import { publicOpenings, publicServices } from "@/services/business";
import type { Business, Service } from "@/types";

const STEPS = [
  { icon: MessageSquareText, title: "Tell us the problem", text: "Chat any time. Our AI receptionist asks a couple of quick questions about the job." },
  { icon: CalendarCheck, title: "Pick a time", text: "See appointment times that are actually free and choose one." },
  { icon: UserRoundCheck, title: "We take it from there", text: "Our team reviews your details and is in touch by email or phone." },
];

export async function BusinessHome({ business: b }: { business: Business }) {
  const services = await publicServices(b.id);
  const hours = openingHours(b);
  return (
    <>
      <a href="#main" className="sr-only focus:not-sr-only focus:absolute focus:z-50 focus:bg-white focus:p-3">Skip to content</a>
      <header className="border-b border-line bg-panel">
        <div className="mx-auto flex max-w-6xl items-center justify-between gap-4 px-5 py-4">
          <span className="flex min-w-0 items-center gap-3">
            <span aria-hidden className="grid size-9 shrink-0 place-items-center rounded-md bg-brand text-sm font-semibold text-white">{initials(b.name)}</span>
            <span className="truncate font-semibold tracking-tight">{b.name}</span>
          </span>
          <span className="flex items-center gap-5 text-sm">
            <nav aria-label="Main" className="hidden items-center gap-5 text-ink-2 lg:flex"><a className="hover:text-ink" href="#services">Services</a><a className="hover:text-ink" href="#hours">Opening hours</a></nav>
            <span className="hidden items-center gap-2 text-ink-2 md:flex"><Dot open={hours.open} /> {hours.status}</span>
            {b.phone && <a href={telHref(b.phone)} className="btn btn-secondary"><Phone size={15} aria-hidden /><span className="hidden sm:inline">{b.phone}</span><span className="sm:hidden">Call</span></a>}
            <Link href={`/chat/${b.slug}`} className="btn btn-primary"><MessageSquareText size={15} aria-hidden /> Chat</Link>
          </span>
        </div>
      </header>

      <main id="main">
        <section className="bg-brand-dark text-white">
          <div className="mx-auto grid max-w-6xl items-center gap-12 px-5 py-16 sm:py-24 lg:grid-cols-[1fr_20rem]">
            <div className="max-w-2xl">
              <h1 className="text-4xl leading-[1.08] font-semibold tracking-tight sm:text-[56px]">What needs fixing at your place?</h1>
              {b.description && <p className="mt-5 max-w-xl text-lg text-white/80">{b.description}</p>}
              <div className="mt-8"><Starter slug={b.slug} suggestions={[...services.slice(0, 2).map((s) => s.name), "Ask about prices"]} /></div>
            </div>
            <Suspense fallback={<OpeningsSkeleton />}><NextOpenings business={b} services={services} /></Suspense>
          </div>
        </section>

        <section className="mx-auto max-w-6xl px-5 py-16">
          <ol className="grid gap-8 md:grid-cols-3">
            {STEPS.map(({ icon: Icon, title, text }) => (
              <li key={title} className="flex gap-4 md:block">
                <span aria-hidden className="grid size-10 shrink-0 place-items-center rounded-md bg-accent-soft text-ink"><Icon size={19} /></span>
                <div className="md:mt-4"><h2 className="font-semibold">{title}</h2><p className="mt-1 max-w-xs text-sm text-ink-2">{text}</p></div>
              </li>
            ))}
          </ol>
        </section>

        <section className="mx-auto grid max-w-6xl gap-10 px-5 pb-20 lg:grid-cols-[1fr_20rem]">
          <div>
            <h2 id="services" className="text-2xl font-semibold tracking-tight">Services and guide prices</h2>
            {services.length ? (
              <ul className="card mt-5 divide-y divide-line">
                {services.map((s) => (
                  <li key={s.id} className="flex flex-wrap items-center justify-between gap-x-6 gap-y-3 px-5 py-5">
                    <div className="min-w-0 flex-1 basis-64">
                      <h3 className="font-medium">{s.name}</h3>
                      {s.description && <p className="mt-0.5 text-sm text-ink-2">{s.description}</p>}
                      <p className="mt-2 flex flex-wrap items-center gap-x-4 text-sm"><span className="font-medium">{priceLabel(s.price_from, s.price_to)}</span><span className="inline-flex items-center gap-1.5 text-ink-3"><Clock size={14} aria-hidden /> {durationLabel(s.estimated_duration)}</span></p>
                    </div>
                    <AskButton slug={b.slug} label={`Ask about ${s.name}`} message={`Hi, I'd like to ask about ${s.name}.`}>Ask about this</AskButton>
                  </li>
                ))}
              </ul>
            ) : <p className="mt-3 text-ink-2">Chat with us to find out how we can help.</p>}
          </div>
          <aside>
            <h2 id="hours" className="text-2xl font-semibold tracking-tight">Opening hours</h2>
            <div className="card mt-5 p-5">
              <p className="flex items-center gap-2 text-sm font-medium"><Dot open={hours.open} /> {hours.status}</p>
              <dl className="mt-4 space-y-2 text-sm">
                {hours.week.map((d) => <div key={d.day} className={`flex justify-between gap-4 ${d.today ? "font-medium" : "text-ink-2"}`}><dt>{d.day}</dt><dd className="text-right">{d.label}</dd></div>)}
              </dl>
              <div className="mt-5 space-y-3 border-t border-line pt-5 text-sm text-ink-2">
                {b.address && <p className="flex gap-2.5"><MapPin size={16} aria-hidden className="mt-0.5 shrink-0" /> {b.address}</p>}
                {b.email && <p className="flex gap-2.5"><Mail size={16} aria-hidden className="mt-0.5 shrink-0" /> <a className="break-all hover:underline" href={`mailto:${b.email}`}>{b.email}</a></p>}
              </div>
            </div>
          </aside>
        </section>
      </main>
      <footer className="border-t border-line bg-panel">
        <div className="mx-auto flex max-w-6xl flex-wrap justify-between gap-3 px-5 py-6 text-sm text-ink-3"><span>{b.name}</span><Link href="/login" className="hover:text-ink">Staff sign in</Link></div>
      </footer>
    </>
  );
}

const Dot = ({ open }: { open: boolean }) => <span aria-hidden className={`size-2 rounded-full ${open ? "bg-emerald-600" : "bg-ink-3/50"}`} />;

async function NextOpenings({ business: b, services }: { business: Business; services: Service[] }) {
  const openings = await publicOpenings(b, services);
  if (!openings.length) return null;
  return (
    <div>
      <h2 className="font-semibold">Next free times</h2>
      <ul className="mt-4 space-y-2">
        {openings.map((o) => {
          const t = inZone(o.start, b.timezone);
          return <li key={o.start}><OpeningButton slug={b.slug} day={t.toFormat("cccc d LLL")} time={t.toFormat("h:mm a")} /></li>;
        })}
      </ul>
      <p className="mt-3 text-sm text-white/70">Other times are available in chat.</p>
    </div>
  );
}

function OpeningsSkeleton() {
  return (
    <div role="status" aria-label="Loading free times">
      <div className="h-5 w-32 animate-pulse rounded bg-white/15 motion-reduce:animate-none" />
      <div className="mt-4 space-y-2">{[0, 1, 2].map((i) => <div key={i} className="h-12 animate-pulse rounded-md bg-white/10 motion-reduce:animate-none" />)}</div>
    </div>
  );
}
