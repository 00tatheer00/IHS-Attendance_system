import type { Metadata } from "next";
import { requireStudent } from "@/lib/auth";
import { PasswordForm } from "./password-form";

export const metadata: Metadata = { title: "Change password" };

export default async function PasswordPage() {
  const { profile } = await requireStudent();
  const first = profile.must_change_password;
  return (
    <div className="space-y-5">
      <div className="bg-hero relative overflow-hidden rounded-[28px] p-5 text-white shadow-xl shadow-indigo-950/20">
        <div className="pointer-events-none absolute -top-16 -right-10 size-48 rounded-full bg-white/15 blur-3xl" />
        <h1 className="relative text-xl font-bold tracking-tight">{first ? "Welcome! Choose your password" : "Change password"}</h1>
        <p className="relative mt-1 text-sm text-indigo-100/85">
          {first
            ? "The password in your email was temporary. Pick your own — at least 8 characters — to continue."
            : "Use at least 8 characters that only you know."}
        </p>
      </div>
      <PasswordForm />
    </div>
  );
}
