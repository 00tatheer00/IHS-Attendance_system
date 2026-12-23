import { NextResponse, type NextRequest } from "next/server";
import { createAdminClient } from "@/lib/supabase/server";
import { sendTimetableNotifications } from "@/lib/push/send";

export const maxDuration = 30;

/**
 * Triggers upcoming timetable class reminders for students in the matching
 * department & section. Protected by CRON_SECRET Bearer token.
 */
export async function GET(req: NextRequest) {
  const secret = process.env.CRON_SECRET;
  if (!secret || req.headers.get("authorization") !== `Bearer ${secret}`) {
    return NextResponse.json({ error: "Not allowed" }, { status: 401 });
  }
  const db = createAdminClient();
  const res = await sendTimetableNotifications(db);
  return NextResponse.json(res, { status: res.ok ? 200 : 500 });
}
