import Link from "next/link";
import { BusinessHome } from "@/components/site/BusinessHome";
import { publicBusiness } from "@/services/business";

export const dynamic = "force-dynamic";

export default async function Home() {
  const business = await publicBusiness();
  if (business) return <BusinessHome business={business} />;
  return (
    <main className="mx-auto flex min-h-dvh max-w-2xl flex-col justify-center px-6 py-16">
      <h1 className="text-4xl leading-[1.1] font-semibold tracking-tight sm:text-5xl">Never miss another job enquiry.</h1>
      <p className="mt-5 max-w-lg text-lg text-ink-2">An AI receptionist for home services. It answers customers, captures leads and books appointments, so you can stay on the tools.</p>
      <div className="mt-8 flex gap-2">
        <Link className="btn btn-primary h-11 px-5" href="/signup">Create an account</Link>
        <Link className="btn btn-secondary h-11 px-5" href="/login">Sign in</Link>
      </div>
    </main>
  );
}
