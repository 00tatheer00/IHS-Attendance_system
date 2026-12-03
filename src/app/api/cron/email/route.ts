import { NextResponse, type NextRequest } from "next/server";
import { createAdminClient } from "@/lib/supabase/server";
import { sendAttendanceEmails } from "@/lib/email/send";
import { sendStudentLogins } from "@/lib/email/login";

// Sending a few hundred emails takes a while
export const maxDuration = 60;

/**
 * Daily Vercel Cron (see vercel.json).
 * 1. Sends login credentials to any active students who have an email but haven't
 *    received their login yet (remaining from yesterday's limit or newly added).
 * 2. Uses any leftover daily quota to send weekly attendance reports.
 */
export async function GET(req: NextRequest) {
  const secret = process.env.CRON_SECRET;
  if (!secret || req.headers.get("authorization") !== `Bearer ${secret}`) {
    return NextResponse.json({ error: "Not allowed" }, { status: 401 });
  }
  const db = createAdminClient();
  const logins = await sendStudentLogins(db, {});
  const weekly = await sendAttendanceEmails(db, { kind: "weekly" });
  const error = logins.error || weekly.error;
  return NextResponse.json({ logins, weekly }, { status: error ? 500 : 200 });
}
