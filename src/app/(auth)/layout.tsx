import Link from "next/link";
import { MessageSquareText } from "lucide-react";

export default function AuthLayout({ children }: { children: React.ReactNode }) {
  return (
    <main className="mx-auto flex min-h-dvh max-w-sm flex-col justify-center px-5 py-10">
      <Link href="/" className="mb-6 flex items-center gap-2.5 self-start font-semibold tracking-tight">
        <span aria-hidden className="grid size-8 place-items-center rounded-md bg-brand text-white"><MessageSquareText size={16} /></span> AI Receptionist
      </Link>
      <div className="card p-7">{children}</div>
    </main>
  );
}
