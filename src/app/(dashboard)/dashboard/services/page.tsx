import type { Metadata } from "next";
import { ServiceManager } from "@/components/services/ServiceManager";
import { pageSession } from "@/lib/supabase/session";
import { listServices } from "@/services/business";

export const metadata: Metadata = { title: "Services" };

export default async function Services() {
  const { db, business, profile } = await pageSession();
  return <ServiceManager services={await listServices(db, business.id)} canEdit={profile.role === "owner"} />;
}
