"use server";
import { randomUUID } from "node:crypto";
import { cookies } from "next/headers";
import { redirect } from "next/navigation";
import { z } from "zod";
import { createAdminClient, createClient } from "@/lib/supabase/server";
import { STUDENT_SESSION_COOKIE, getViewer } from "@/lib/auth";
import { studentEmail } from "@/config/institute";
import { sendStudentLogins } from "@/lib/email/login";

export type FormState = { error?: string; ok?: boolean } | undefined;

const signInSchema = z.discriminatedUnion("mode", [
  z.object({ mode: z.literal("student"), roll: z.string().trim().min(3, "Enter your roll number"), password: z.string().min(1, "Enter your password") }),
  z.object({ mode: z.literal("teacher"), email: z.string().trim().email("Enter a valid email"), password: z.string().min(1, "Enter your password") }),
]);

export async function signIn(_: FormState, formData: FormData): Promise<FormState> {
  const parsed = signInSchema.safeParse(Object.fromEntries(formData));
  if (!parsed.success) return { error: parsed.error.issues[0]?.message };
  const input = parsed.data;

  const supabase = await createClient();
  const email = input.mode === "student" ? studentEmail(input.roll) : input.email;
  const { data, error } = await supabase.auth.signInWithPassword({ email, password: input.password });
  if (error || !data.user) {
    return {
      error:
        input.mode === "student"
          ? "Roll number or password is incorrect. Your first password is the last 6 digits of your CNIC."
          : "Email or password is incorrect.",
    };
  }

  const { data: profile } = await supabase
    .from("profiles")
    .select("role, must_change_password")
    .eq("id", data.user.id)
    .single();

  if (!profile) {
    await supabase.auth.signOut();
    return { error: "This account has no profile. Ask your teacher to set it up." };
  }
  if (profile.role === "student") {
    const sessionId = randomUUID();
    const admin = createAdminClient();
    const { error: sessErr } = await admin
      .from("profiles")
      .update({ active_session_id: sessionId })
      .eq("id", data.user.id);
    if (!sessErr) {
      const store = await cookies();
      store.set(STUDENT_SESSION_COOKIE, sessionId, {
        httpOnly: true,
        sameSite: "lax",
        secure: process.env.NODE_ENV === "production",
        path: "/",
        maxAge: 60 * 60 * 24 * 365,
      });
      await supabase.auth.signOut({ scope: "others" }).catch(() => {});
    }
    redirect(profile.must_change_password ? "/portal/password" : "/portal");
  }
  redirect("/dashboard");
}

export async function signOut() {
  const supabase = await createClient();
  await supabase.auth.signOut({ scope: "local" }).catch(() => {});
  (await cookies()).delete(STUDENT_SESSION_COOKIE);
  redirect("/login");
}

const passwordSchema = z
  .object({
    password: z.string().min(8, "Use at least 8 characters"),
    confirm: z.string(),
  })
  .refine((v) => v.password === v.confirm, { message: "Passwords do not match", path: ["confirm"] });

export async function changePassword(_: FormState, formData: FormData): Promise<FormState> {
  const parsed = passwordSchema.safeParse(Object.fromEntries(formData));
  if (!parsed.success) return { error: parsed.error.issues[0]?.message };
  // Identify the user from their session (the profile read is checked by the
  // database), then change the password with the admin API. This doesn't depend
  // on the browser's refresh token, which may have been rotated or revoked —
  // the cause of "Auth session missing" on the first-login password page.
  const viewer = await getViewer();
  if (!viewer) return { error: "Your sign-in has expired. Please sign in again with the password from your email." };
  const admin = createAdminClient();
  const { error } = await admin.auth.admin.updateUserById(viewer.userId, { password: parsed.data.password });
  if (error) return { error: error.message };
  await admin.from("profiles").update({ must_change_password: false }).eq("id", viewer.userId);
  return { ok: true };
}

// ---------- First-run setup ------------------------------------------

export async function hasAdmin() {
  const admin = createAdminClient();
  const { count } = await admin.from("profiles").select("id", { count: "exact", head: true }).eq("role", "admin");
  return (count ?? 0) > 0;
}

const setupSchema = z.object({
  full_name: z.string().trim().min(3, "Enter your full name"),
  email: z.string().trim().email("Enter a valid email"),
  password: z.string().min(8, "Use at least 8 characters"),
});

/** Creates the first admin/teacher account. Disabled once an admin exists. */
export async function setupAdmin(_: FormState, formData: FormData): Promise<FormState> {
  const parsed = setupSchema.safeParse(Object.fromEntries(formData));
  if (!parsed.success) return { error: parsed.error.issues[0]?.message };
  if (await hasAdmin()) return { error: "Setup is already complete. Please sign in." };

  const { full_name, email, password } = parsed.data;
  const admin = createAdminClient();
  const { data, error } = await admin.auth.admin.createUser({ email, password, email_confirm: true });
  if (error || !data.user) return { error: error?.message ?? "Could not create the account." };

  const uid = data.user.id;
  const p = await admin.from("profiles").insert({ id: uid, role: "admin", full_name });
  const t = await admin.from("teachers").insert({ user_id: uid, full_name, email });
  if (p.error || t.error) {
    await admin.auth.admin.deleteUser(uid);
    return { error: (p.error ?? t.error)!.message };
  }

  const supabase = await createClient();
  await supabase.auth.signInWithPassword({ email, password });
  redirect("/dashboard");
}

// ---------- Forgot password (students) ---------------------------------

const forgotSchema = z.object({ email: z.string().trim().toLowerCase().email("Enter your email") });

/**
 * Emails a new random password to a student's email. Always answers the same
 * way, so nobody can find out which emails are registered.
 */
export async function forgotPassword(_: FormState, formData: FormData): Promise<FormState> {
  const parsed = forgotSchema.safeParse(Object.fromEntries(formData));
  if (!parsed.success) return { error: parsed.error.issues[0]?.message };
  const done: FormState = { ok: true };
  const admin = createAdminClient();
  const { data: s } = await admin
    .from("students")
    .select("id, roll_no")
    .ilike("email", parsed.data.email.replace(/[\\%_]/g, "\\$&"))
    .eq("status", "active")
    .not("user_id", "is", null)
    .maybeSingle();
  if (!s) return done;
  // At most one new password every 10 minutes
  const { count } = await admin
    .from("email_log")
    .select("id", { count: "exact", head: true })
    .eq("student_id", s.id)
    .eq("kind", "login")
    .gte("sent_at", new Date(Date.now() - 10 * 60_000).toISOString());
  if (count) return done;
  await sendStudentLogins(admin, { roll: s.roll_no as string, reset: true });
  return done;
}
