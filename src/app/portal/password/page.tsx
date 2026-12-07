import type { Metadata } from "next";
import { requireStudent } from "@/lib/auth";
import { createAdminClient } from "@/lib/supabase/server";
import { PasswordForm } from "./password-form";

export const metadata: Metadata = { title: "Change password" };

export default async function PasswordPage() {
  const { profile, userId } = await requireStudent();
  const first = profile.must_change_password;
  // The sign-in email (shown in the form; the current password is checked against it)
  const { data } = await createAdminClient().auth.admin.getUserById(userId);
  const email = data.user?.email ?? "";
  return (
    <div className="space-y-5">
      <div className="bg-hero relative overflow-hidden rounded-3xl p-5 text-white shadow-xl shadow-indigo-950/20">
        <div className="pointer-events-none absolute -top-16 -right-10 size-48 rounded-full bg-white/15 blur-3xl" />
        <h1 className="relative text-xl font-bold tracking-tight">{first ? "Welcome! Choose your password" : "Change password"}</h1>
        <p className="relative mt-1 text-sm text-indigo-100/85">
          {first
            ? "The password in your email was temporary. Enter it below, then pick your own — at least 8 characters."
            : "Use at least 8 characters that only you know."}
        </p>
      </div>
      <PasswordForm email={email} first={first} />
    </div>
  );
}
