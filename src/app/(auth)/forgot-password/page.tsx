import type { Metadata } from "next";
import Link from "next/link";
import { AuthForm } from "@/components/auth/AuthForm";
import { requestReset } from "../actions";

export const metadata: Metadata = { title: "Reset password" };

export default function Forgot() {
  return (
    <>
      <h1 className="text-xl font-semibold tracking-tight">Reset your password</h1>
      <AuthForm action={requestReset} submit="Send reset link" fields={[{ name: "email", label: "Email", type: "email", autoComplete: "email" }]} />
      <p className="mt-5 text-sm text-ink-2"><Link className="hover:text-ink" href="/login">Back to sign in</Link></p>
    </>
  );
}
