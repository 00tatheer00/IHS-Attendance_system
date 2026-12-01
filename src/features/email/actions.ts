"use server";
import { revalidatePath } from "next/cache";
import { assertStaff } from "@/lib/auth";
import { createAdminClient } from "@/lib/supabase/server";
import { sendAttendanceEmails, type SendResult } from "@/lib/email/send";

/** Admin: email attendance reports (or low-attendance warnings) now. */
export async function sendEmailsNow(input: { kind: "report" | "warning"; dept?: string; section?: string }): Promise<SendResult> {
  const { profile } = await assertStaff();
  if (profile.role !== "admin") return { sent: 0, failed: 0, skipped: 0, waiting: 0, errors: [], error: "Only an administrator can send emails." };
  const dept = input.dept?.toUpperCase().replace(/[^A-Z]/g, "").slice(0, 5) || null;
  const section = input.section?.toUpperCase().replace(/[^A-Z]/g, "").slice(0, 1) || null;
  try {
    const res = await sendAttendanceEmails(createAdminClient(), { kind: input.kind === "warning" ? "warning" : "report", dept, section });
    revalidatePath("/dashboard/emails");
    return res;
  } catch (e) {
    return { sent: 0, failed: 0, skipped: 0, waiting: 0, errors: [], error: (e as Error).message };
  }
}
