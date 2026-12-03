import "server-only";
import type { SupabaseClient } from "@supabase/supabase-js";
import { fetchAll } from "@/lib/queries";
import { fmtDate, todayPK } from "@/lib/format";
import { siteUrl } from "@/config/site";
import { EMAIL_DAILY_LIMIT, emailConfig, pool, sendEmail } from "./brevo";
import { isLow, renderReportEmail, type StudentReport } from "./report";

export type EmailKind = "report" | "weekly" | "warning";

interface StudentRow {
  id: string;
  roll_no: string;
  full_name: string;
  email: string;
  class: { section: string | null; department: { code: string; name: string; is_locked: boolean }; batch: { name: string } };
}

/** Attendance reports for every active student with an email (optionally one department / section). */
export async function loadReports(db: SupabaseClient, filter: { dept?: string | null; section?: string | null; roll?: string | null } = {}): Promise<StudentReport[]> {
  const students = (
    await fetchAll<StudentRow>((a, b) =>
      db
        .from("students")
        .select("id, roll_no, full_name, email, class:classes(section, department:departments(code, name, is_locked), batch:batches(name))")
        .eq("status", "active")
        .not("email", "is", null)
        .match(filter.roll ? { roll_no: filter.roll } : {})
        .range(a, b) as unknown as PromiseLike<{ data: StudentRow[] | null; error: unknown }>,
    )
  ).filter(
    (s) =>
      !s.class.department.is_locked &&
      (!filter.dept || s.class.department.code === filter.dept) &&
      (!filter.section || s.class.section === filter.section),
  );
  if (!students.length) return [];

  type Stat = { student_id: string; offering_id: string; present: number; absent: number; excused: number; total: number; percentage: number | null };
  const stats: Stat[] = [];
  for (let i = 0; i < students.length; i += 150) {
    const { data, error } = await db
      .from("student_course_stats")
      .select("student_id, offering_id, present, absent, excused, total, percentage")
      .in("student_id", students.slice(i, i + 150).map((s) => s.id));
    if (error) throw error;
    stats.push(...((data ?? []) as Stat[]));
  }
  const offeringIds = [...new Set(stats.map((s) => s.offering_id))];
  const subjectOf = new Map<string, { code: string; name: string }>();
  for (let i = 0; i < offeringIds.length; i += 150) {
    const { data } = await db.from("course_offerings").select("id, subject:subjects(code, name)").in("id", offeringIds.slice(i, i + 150));
    for (const o of (data ?? []) as unknown as { id: string; subject: { code: string; name: string } }[]) subjectOf.set(o.id, o.subject);
  }

  const byStudent = new Map<string, Stat[]>();
  for (const s of stats) byStudent.set(s.student_id, [...(byStudent.get(s.student_id) ?? []), s]);

  return students
    .map((s) => {
      const courses = (byStudent.get(s.id) ?? [])
        .map((c) => ({
          code: subjectOf.get(c.offering_id)?.code ?? "—",
          name: subjectOf.get(c.offering_id)?.name ?? "",
          present: Number(c.present),
          absent: Number(c.absent),
          excused: Number(c.excused),
          total: Number(c.total),
          percentage: c.percentage === null ? null : Number(c.percentage),
        }))
        .sort((a, b) => a.code.localeCompare(b.code));
      const present = courses.reduce((n, c) => n + c.present, 0);
      const counted = courses.reduce((n, c) => n + c.present + c.absent, 0);
      return {
        studentId: s.id,
        roll: s.roll_no,
        name: s.full_name,
        email: s.email,
        department: s.class.department.name,
        section: s.class.section,
        batch: s.class.batch.name,
        courses,
        present,
        counted,
        overall: counted ? (100 * present) / counted : null,
      };
    })
    .sort((a, b) => a.roll.localeCompare(b.roll, undefined, { numeric: true }));
}

/** Emails already sent today (Pakistan time), across all kinds. */
export async function sentToday(db: SupabaseClient) {
  const { count } = await db.from("email_log").select("id", { count: "exact", head: true }).eq("status", "sent").gte("sent_at", `${todayPK()}T00:00:00+05:00`);
  return count ?? 0;
}

export interface SendResult {
  sent: number;
  failed: number;
  /** already received this email recently */
  skipped: number;
  /** left for another day because of the daily limit */
  waiting: number;
  errors: string[];
  error?: string;
}

/**
 * Sends attendance emails and logs each one.
 * - report / warning (button): skips students who got the same kind today.
 * - weekly (cron): skips students who got a weekly report in the last 6 days.
 * Never goes over the daily limit; the rest are sent on a later run.
 */
export async function sendAttendanceEmails(
  db: SupabaseClient,
  opts: { kind: EmailKind; dept?: string | null; section?: string | null; roll?: string | null; onlyLow?: boolean },
): Promise<SendResult> {
  const empty: SendResult = { sent: 0, failed: 0, skipped: 0, waiting: 0, errors: [] };
  if (!emailConfig().ready) return { ...empty, error: "Email is not set up yet. Add BREVO_API_KEY and EMAIL_FROM_ADDRESS in Vercel." };

  let reports = await loadReports(db, opts);
  if (opts.kind === "weekly") reports = reports.filter((r) => r.courses.some((c) => c.total > 0));
  if (opts.onlyLow || opts.kind === "warning") reports = reports.filter(isLow);
  if (!reports.length) return empty;

  const since =
    opts.kind === "weekly" ? new Date(Date.now() - 6 * 86400_000).toISOString() : `${todayPK()}T00:00:00+05:00`;
  const recent = new Set<string>();
  for (let i = 0; i < reports.length; i += 150) {
    const { data, error } = await db
      .from("email_log")
      .select("student_id")
      .eq("kind", opts.kind)
      .eq("status", "sent")
      .gte("sent_at", since)
      .in("student_id", reports.slice(i, i + 150).map((r) => r.studentId));
    if (error) return { ...empty, error: /email_log/.test(error.message) ? "Run the email database update (email_log) in Supabase first." : error.message };
    for (const r of data ?? []) recent.add(r.student_id as string);
  }
  // A single student (test / resend) is always sent, even if emailed today
  const due = opts.roll ? reports : reports.filter((r) => !recent.has(r.studentId));
  const room = Math.max(0, EMAIL_DAILY_LIMIT - (await sentToday(db)));
  const batch = due.slice(0, room);

  const site = siteUrl().toString();
  const today = fmtDate(new Date());
  const results = await pool(batch, 5, async (r) => {
    const m = renderReportEmail(r, { kind: opts.kind, siteUrl: site, today });
    const err = await sendEmail({ to: { email: r.email, name: r.name }, subject: m.subject, html: m.html, text: m.text, tag: opts.kind });
    return { r, err };
  });

  const rows = results.map(({ r, err }) => ({ student_id: r.studentId, email: r.email, kind: opts.kind, status: err ? "failed" : "sent", error: err }));
  for (let i = 0; i < rows.length; i += 200) {
    const { error } = await db.from("email_log").insert(rows.slice(i, i + 200));
    if (error) console.error("email_log insert:", error.message);
  }

  const failed = results.filter((x) => x.err);
  return {
    sent: results.length - failed.length,
    failed: failed.length,
    skipped: reports.length - due.length,
    waiting: due.length - batch.length,
    errors: [...new Set(failed.map((x) => x.err!))].slice(0, 3),
  };
}
