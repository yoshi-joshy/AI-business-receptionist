import type { Metadata } from "next";
import { Shell } from "@/components/dashboard/Shell";
import { pageSession } from "@/lib/supabase/session";

export const metadata: Metadata = { title: { default: "Dashboard", template: "%s | Dashboard" } };

export default async function DashboardLayout({ children }: { children: React.ReactNode }) {
  const { db, profile, business } = await pageSession();
  const head = { count: "exact" as const, head: true };
  const [leads, requests] = await Promise.all([
    db.from("leads").select("id", head).eq("business_id", business.id).eq("status", "new"),
    db.from("appointments").select("id", head).eq("business_id", business.id).eq("status", "requested").gt("scheduled_start", new Date().toISOString()),
  ]);
  return (
    <Shell business={business.name} slug={business.slug} user={profile.full_name || profile.email} role={profile.role}
      counts={{ "/dashboard/leads": leads.count ?? 0, "/dashboard/appointments": requests.count ?? 0 }}>
      {children}
    </Shell>
  );
}
