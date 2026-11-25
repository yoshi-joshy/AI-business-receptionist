import type { Metadata } from "next";
import { notFound } from "next/navigation";
import { ChatScreen } from "@/components/chat/ChatScreen";
import { publicBusiness } from "@/services/business";

export const metadata: Metadata = { title: "Chat" };

export default async function BusinessChatPage({ params }: { params: Promise<{ slug: string }> }) {
  const b = await publicBusiness((await params).slug);
  if (!b) notFound();
  return <ChatScreen business={b} />;
}
