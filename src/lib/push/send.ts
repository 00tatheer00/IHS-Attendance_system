import "server-only";
import { sendNotification, setVapidDetails } from "web-push";
import type { SupabaseClient } from "@supabase/supabase-js";
import type { AttendanceStatus } from "@/lib/types";
import { nowInPK, TIMETABLE_SLOTS } from "@/config/timetable";

export interface PushPayload {
  title: string;
  body: string;
  url?: string;
  tag?: string;
}

interface SubRow {
  id: string;
  endpoint: string;
  p256dh: string;
  auth: string;
  student_id: string | null;
}

let vapidReady = false;

export function pushConfig() {
  const publicKey = process.env.NEXT_PUBLIC_VAPID_PUBLIC_KEY?.trim();
  const privateKey = process.env.VAPID_PRIVATE_KEY?.trim();
  const subject = process.env.VAPID_SUBJECT?.trim() || "mailto:tatheerabidi00@gmail.com";
  return {
    ready: Boolean(publicKey && privateKey),
    publicKey: publicKey ?? "",
    privateKey: privateKey ?? "",
    subject,
  };
}

function ensureVapid() {
  const cfg = pushConfig();
  if (!cfg.ready) return false;
  if (!vapidReady) {
    setVapidDetails(cfg.subject, cfg.publicKey, cfg.privateKey);
    vapidReady = true;
  }
  return true;
}

async function sendToSubscriptions(db: SupabaseClient, subs: SubRow[], payload: PushPayload) {
  if (!subs.length || !ensureVapid()) return { sent: 0, removed: 0 };
  const body = JSON.stringify(payload);
  let sent = 0;
  const staleIds: string[] = [];

  await Promise.all(
    subs.map(async (sub) => {
      try {
        await sendNotification(
          { endpoint: sub.endpoint, keys: { p256dh: sub.p256dh, auth: sub.auth } },
          body,
          { TTL: 60 * 60 },
        );
        sent += 1;
      } catch (err) {
        const status = (err as { statusCode?: number }).statusCode;
        if (status === 404 || status === 410) staleIds.push(sub.id);
      }
    }),
  );

  if (staleIds.length) {
    await db.from("push_subscriptions").delete().in("id", staleIds);
  }
  return { sent, removed: staleIds.length };
}

/** Notify specific students about an attendance mark (Present / Absent / Leave). */
export async function notifyStudentsAttendance(
  db: SupabaseClient,
  items: { studentId: string; status: AttendanceStatus; courseLabel?: string }[],
) {
  if (!items.length || !ensureVapid()) return;
  const ids = [...new Set(items.map((i) => i.studentId))];
  const { data: subs, error } = await db
    .from("push_subscriptions")
    .select("id, endpoint, p256dh, auth, student_id")
    .in("student_id", ids);
  if (error || !subs?.length) return;

  const byStudent = new Map<string, SubRow[]>();
  for (const s of subs as SubRow[]) {
    if (!s.student_id) continue;
    byStudent.set(s.student_id, [...(byStudent.get(s.student_id) ?? []), s]);
  }

  const labelFor = (status: AttendanceStatus) =>
    status === "present" ? "Marked Present ✓" : status === "absent" ? "Marked Absent" : "Marked On Leave";

  await Promise.all(
    items.map(async (item) => {
      const list = byStudent.get(item.studentId);
      if (!list?.length) return;
      await sendToSubscriptions(db, list, {
        title: labelFor(item.status),
        body: item.courseLabel ? `${item.courseLabel} — tap to view your attendance.` : "Tap to view your updated attendance.",
        url: "/portal",
        tag: `att-${item.studentId}`,
      });
    }),
  );
}

/** Notify enrolled students of a class when attendance scanning starts. */
export async function notifyClassStarted(db: SupabaseClient, sessionId: string, offeringId: string) {
  if (!ensureVapid()) return;
  const [{ data: offering }, { data: enrolled }] = await Promise.all([
    db
      .from("course_offerings")
      .select("subject:subjects(code, name), class:classes(section, department:departments(code, name))")
      .eq("id", offeringId)
      .maybeSingle(),
    db.from("enrollments").select("student_id").eq("offering_id", offeringId),
  ]);
  const studentIds = (enrolled ?? []).map((e) => e.student_id as string);
  if (!studentIds.length) return;

  const { data: subs } = await db
    .from("push_subscriptions")
    .select("id, endpoint, p256dh, auth, student_id")
    .in("student_id", studentIds);
  if (!subs?.length) return;

  const o = offering as unknown as {
    subject: { code: string; name: string };
    class: { section: string | null; department: { code: string; name: string } };
  } | null;
  const course = o ? `${o.subject.code} · BS ${o.class.department.name}${o.class.section ? ` (${o.class.section})` : ""}` : "Your class";

  await sendToSubscriptions(db, subs as SubRow[], {
    title: `Class started: ${course}`,
    body: "Attendance is open — open your ID card QR code.",
    url: "/portal/card",
    tag: `session-${sessionId}`,
  });
}

function toMinutes(hhmm: string) {
  const [h, m] = hhmm.split(":").map(Number);
  return (h ?? 0) * 60 + (m ?? 0);
}

/**
 * Sends timetable class reminders to subscribed students of ONLY the
 * matching department & section for upcoming slots (within 25 mins) or
 * when manually triggered for a specific slotId.
 */
export async function sendTimetableNotifications(db: SupabaseClient, opts: { slotId?: string } = {}) {
  if (!ensureVapid()) return { ok: false, error: "VAPID keys not configured", sent: 0 };
  const now = nowInPK();
  const nowMins = toMinutes(now.hhmm);

  const candidates = opts.slotId
    ? TIMETABLE_SLOTS.filter((s) => s.id === opts.slotId)
    : TIMETABLE_SLOTS.filter((s) => {
        if (s.day !== now.day) return false;
        const diff = toMinutes(s.start) - nowMins;
        return diff >= -5 && diff <= 25;
      });

  if (!candidates.length) return { ok: true, sent: 0, slots: 0 };

  let totalSent = 0;
  let notifiedSlots = 0;

  for (const slot of candidates) {
    if (!opts.slotId) {
      const { error: logErr } = await db.from("push_log").insert({ slot_id: slot.id, sent_date: now.date });
      if (logErr) continue; // Already sent today or table missing
    }

    const { data: students } = await db
      .from("students")
      .select("id, class:classes!inner(section, department:departments!inner(code))")
      .eq("status", "active")
      .eq("class.department.code", slot.dept);

    const matchingIds = (students ?? [])
      .filter((st) => {
        const cls = (st as unknown as { class: { section: string | null } }).class;
        return !slot.section || !cls.section || cls.section === slot.section;
      })
      .map((st) => st.id as string);

    if (!matchingIds.length) continue;

    const { data: subs } = await db
      .from("push_subscriptions")
      .select("id, endpoint, p256dh, auth, student_id")
      .in("student_id", matchingIds);
    if (!subs?.length) continue;

    const res = await sendToSubscriptions(db, subs as SubRow[], {
      title: `Class reminder: ${slot.title}`,
      body: `${slot.timeLabel}${slot.room ? ` · Room ${slot.room}` : ""} — keep your ID card ready.`,
      url: "/portal/timetable",
      tag: `tt-${slot.id}-${now.date}`,
    });
    totalSent += res.sent;
    notifiedSlots += 1;
  }

  return { ok: true, sent: totalSent, slots: notifiedSlots };
}
