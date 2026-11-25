import type { Metadata } from "next";
import { notFound } from "next/navigation";
import { BusinessHome } from "@/components/site/BusinessHome";
import { publicBusiness } from "@/services/business";

type Props = { params: Promise<{ slug: string }> };

export async function generateMetadata({ params }: Props): Promise<Metadata> {
  const b = await publicBusiness((await params).slug);
  return { title: b?.name };
}

export default async function BusinessPage({ params }: Props) {
  const b = await publicBusiness((await params).slug);
  if (!b) notFound();
  return <BusinessHome business={b} />;
}
