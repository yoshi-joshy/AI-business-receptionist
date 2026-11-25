import type { Metadata } from "next";
import Link from "next/link";
import { AuthForm } from "@/components/auth/AuthForm";
import { signIn } from "../actions";

export const metadata: Metadata = { title: "Sign in" };

export default async function Login({ searchParams }: { searchParams: Promise<{ error?: string }> }) {
  const { error } = await searchParams;
  return (
    <>
      <h1 className="text-xl font-semibold tracking-tight">Sign in</h1>
      <AuthForm action={signIn} submit="Sign in" initialError={error === "link" ? "That link is invalid or has expired." : undefined}
        fields={[{ name: "email", label: "Email", type: "email", autoComplete: "email" }, { name: "password", label: "Password", type: "password", autoComplete: "current-password" }]} />
      <p className="mt-5 flex justify-between text-sm text-ink-2">
        <Link className="hover:text-ink" href="/forgot-password">Forgot password</Link>
        <Link className="hover:text-ink" href="/signup">Create an account</Link>
      </p>
    </>
  );
}
