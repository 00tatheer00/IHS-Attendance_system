"use server";
import { revalidatePath } from "next/cache";
import { assertStaff } from "@/lib/auth";
import { createAdminClient } from "@/lib/supabase/server";
import { sendAttendanceEmails, type SendResult } from "@/lib/email/send";
import { sendStudentLogins, type LoginResult } from "@/lib/email/login";
import { normalizeRoll } from "@/features/student-info/roll";

/** Admin: email attendance reports (or low-attendance warnings) now. */
export async function sendEmailsNow(input: { kind: "report" | "warning"; dept?: string; section?: string; roll?: string }): Promise<SendResult> {
  const { profile } = await assertStaff();
  if (profile.role !== "admin") return { sent: 0, failed: 0, skipped: 0, waiting: 0, errors: [], error: "Only an administrator can send emails." };
  const dept = input.dept?.toUpperCase().replace(/[^A-Z]/g, "").slice(0, 5) || null;
  const section = input.section?.toUpperCase().replace(/[^A-Z]/g, "").slice(0, 1) || null;
  const roll = input.roll ? normalizeRoll(input.roll) : null;
  if (input.roll && !roll) return { sent: 0, failed: 0, skipped: 0, waiting: 0, errors: [], error: "Enter a complete roll number, e.g. CAR-F26-201." };
  try {
    const res = roll
      ? await sendAttendanceEmails(createAdminClient(), { kind: "report", roll })
      : await sendAttendanceEmails(createAdminClient(), { kind: input.kind === "warning" ? "warning" : "report", dept, section });
    if (roll && !res.error && res.sent + res.failed === 0) {
      return { ...res, error: `${roll} has no email address (or isn’t an active student). Add an email with Edit on the Student data page.` };
    }
    revalidatePath("/dashboard/emails");
    return res;
  } catch (e) {
    return { sent: 0, failed: 0, skipped: 0, waiting: 0, errors: [], error: (e as Error).message };
  }
}

const emptyLogin = (error: string): LoginResult => ({ sent: 0, failed: 0, skipped: 0, waiting: 0, lastSent: null, errors: [], error });

/** Admin: give students their login (email + new random password) by email. */
export async function sendLoginsNow(input: { dept?: string; section?: string; roll?: string }): Promise<LoginResult> {
  const { profile } = await assertStaff();
  if (profile.role !== "admin") return emptyLogin("Only an administrator can send login details.");
  const dept = input.dept?.toUpperCase().replace(/[^A-Z]/g, "").slice(0, 5) || null;
  const section = input.section?.toUpperCase().replace(/[^A-Z]/g, "").slice(0, 1) || null;
  const roll = input.roll ? normalizeRoll(input.roll) : null;
  if (input.roll && !roll) return emptyLogin("Enter a complete roll number, e.g. CAR-F26-201.");
  try {
    const res = await sendStudentLogins(createAdminClient(), roll ? { roll, reset: true } : { dept, section });
    if (roll && !res.error && res.sent + res.failed === 0) {
      return { ...res, error: `${roll} has no email address (or isn’t an active student).` };
    }
    revalidatePath("/dashboard", "layout");
    return res;
  } catch (e) {
    return emptyLogin((e as Error).message);
  }
}
