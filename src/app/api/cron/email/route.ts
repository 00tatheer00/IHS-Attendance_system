import { NextResponse, type NextRequest } from "next/server";
import { createAdminClient } from "@/lib/supabase/server";
import { sendAttendanceEmails } from "@/lib/email/send";

// Sending a few hundred emails takes a while
export const maxDuration = 60;

/**
 * Daily Vercel Cron (see vercel.json). Sends the weekly attendance report to
 * every student who hasn't had one in the last 6 days, up to the daily email
 * limit — so a large school is covered over a few days, then weekly.
 */
export async function GET(req: NextRequest) {
  const secret = process.env.CRON_SECRET;
  if (!secret || req.headers.get("authorization") !== `Bearer ${secret}`) {
    return NextResponse.json({ error: "Not allowed" }, { status: 401 });
  }
  const res = await sendAttendanceEmails(createAdminClient(), { kind: "weekly" });
  return NextResponse.json(res, { status: res.error ? 500 : 200 });
}
