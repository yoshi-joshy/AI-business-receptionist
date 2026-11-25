import type { Metadata } from "next";
import { notFound } from "next/navigation";
import { ChatScreen } from "@/components/chat/ChatScreen";
import { publicBusiness } from "@/services/business";

export const metadata: Metadata = { title: "Chat" };
export const dynamic = "force-dynamic";

export default async function ChatPage() {
  const b = await publicBusiness();
  if (!b) notFound();
  return <ChatScreen business={b} />;
}
