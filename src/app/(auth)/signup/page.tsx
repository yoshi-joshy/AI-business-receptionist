import type { Metadata } from "next";
import Link from "next/link";
import { AuthForm } from "@/components/auth/AuthForm";
import { signUp } from "../actions";

export const metadata: Metadata = { title: "Create an account" };

export default function SignUp() {
  return (
    <>
      <h1 className="text-xl font-semibold tracking-tight">Create your business account</h1>
      <p className="mt-1 text-sm text-ink-2">Joining an existing business? Ask the owner to invite you.</p>
      <AuthForm action={signUp} submit="Create account"
        fields={[{ name: "email", label: "Email", type: "email", autoComplete: "email" }, { name: "password", label: "Password", type: "password", autoComplete: "new-password", hint: "At least 10 characters", minLength: 10 }]} />
      <p className="mt-5 text-sm text-ink-2"><Link className="hover:text-ink" href="/login">Already have an account? Sign in</Link></p>
    </>
  );
}
