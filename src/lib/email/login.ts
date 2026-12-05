import "server-only";
import { randomInt } from "node:crypto";
import type { SupabaseClient } from "@supabase/supabase-js";
import { INSTITUTE } from "@/config/institute";
import { siteUrl } from "@/config/site";
import { EMAIL_DAILY_LIMIT, emailConfig, pool, sendEmail } from "./brevo";
import { sentToday } from "./send";

/** Readable random password, e.g. "ihs-7kq4-m2xp" (no look-alike characters). */
export function generatePassword() {
  const chars = "abcdefghjkmnpqrstuvwxyz23456789";
  const pick = (n: number) => Array.from({ length: n }, () => chars[randomInt(chars.length)]).join("");
  return `ihs-${pick(4)}-${pick(4)}`;
}

const esc = (s: string) => s.replace(/[&<>"']/g, (c) => ({ "&": "&amp;", "<": "&lt;", ">": "&gt;", '"': "&quot;", "'": "&#39;" })[c]!);

export function renderLoginEmail(p: { name: string; roll: string; email: string; password: string; site: string; reset: boolean }) {
  const login = `${p.site.replace(/\/$/, "")}/login`;
  const first = p.name.split(" ")[0] ?? p.name;
  const subject = p.reset ? "Your new IHS Attendance password" : "Your IHS Attendance login";
  const html = `<!doctype html><html><head><meta name="viewport" content="width=device-width,initial-scale=1"><meta charset="utf-8"><title>${esc(subject)}</title></head>
<body style="margin:0;padding:0;background:#f3f4f8;font-family:-apple-system,Segoe UI,Roboto,Helvetica,Arial,sans-serif">
<table role="presentation" width="100%" cellpadding="0" cellspacing="0" style="background:#f3f4f8;padding:24px 12px"><tr><td align="center">
<table role="presentation" width="100%" cellpadding="0" cellspacing="0" style="max-width:520px;background:#ffffff;border-radius:18px;overflow:hidden;border:1px solid #e5e7eb">
  <tr><td style="background:#312e81;background-image:linear-gradient(135deg,#1e1b4b,#4338ca);padding:22px 24px;color:#ffffff">
    <div style="font-size:12px;letter-spacing:.06em;text-transform:uppercase;opacity:.8">${esc(INSTITUTE.name)}</div>
    <div style="font-size:20px;font-weight:700;margin-top:4px">${p.reset ? "Your new password" : "Your student login"}</div>
  </td></tr>
  <tr><td style="padding:22px 24px 8px;font-size:15px;color:#111827;line-height:1.5">
    Assalam o Alaikum ${esc(first)},<br>
    ${p.reset ? "Here is your new password" : "Your account for the IHS Attendance portal is ready"}. Sign in to see your attendance and download your ID card.
  </td></tr>
  <tr><td style="padding:10px 24px">
    <table role="presentation" width="100%" cellpadding="0" cellspacing="0" style="background:#f9fafb;border:1px solid #eef0f4;border-radius:12px">
      <tr><td style="padding:12px 16px 4px;font-size:12px;color:#6b7280">Email</td></tr>
      <tr><td style="padding:0 16px 10px;font-size:16px;font-weight:600;color:#111827">${esc(p.email)}</td></tr>
      <tr><td style="padding:4px 16px;font-size:12px;color:#6b7280;border-top:1px solid #eef0f4">Password</td></tr>
      <tr><td style="padding:0 16px 14px;font-size:20px;font-weight:700;letter-spacing:.04em;font-family:Consolas,Menlo,monospace;color:#312e81">${esc(p.password)}</td></tr>
    </table>
  </td></tr>
  <tr><td align="center" style="padding:14px 24px 6px">
    <a href="${esc(login)}" style="display:inline-block;background:#4338ca;color:#ffffff;text-decoration:none;font-weight:600;font-size:15px;padding:13px 28px;border-radius:12px">Sign in</a>
  </td></tr>
  <tr><td style="padding:12px 24px 24px;font-size:12px;color:#6b7280;line-height:1.6">
    You will be asked to choose your own password the first time you sign in.<br>
    Roll number: ${esc(p.roll)} · Don’t share your password with anyone.<br>
    Forgot it later? Use “Forgot password” on the sign-in page.
  </td></tr>
</table>
<div style="font-size:11px;color:#9ca3af;margin-top:12px">${esc(INSTITUTE.name)} · Attendance system</div>
</td></tr></table></body></html>`;
  const text = `Assalam o Alaikum ${first},

${p.reset ? "Here is your new password" : "Your IHS Attendance login is ready"}.

Email: ${p.email}
Password: ${p.password}

Sign in: ${login}
You will be asked to choose your own password the first time you sign in.
Roll number: ${p.roll}. Don't share your password with anyone.`;
  return { subject, html, text };
}

interface LoginStudent {
  id: string;
  roll_no: string;
  full_name: string;
  email: string;
  user_id: string | null;
  class: { section: string | null; department: { code: string; name: string; is_locked: boolean } };
}

export interface LoginResult {
  sent: number;
  failed: number;
  skipped: number;
  waiting: number;
  lastSent: { roll: string; department: string } | null;
  errors: string[];
  error?: string;
}

/** Creates (or resets) the student's login with a new random password. Returns an error message or null. */
async function setStudentLogin(db: SupabaseClient, s: LoginStudent, password: string): Promise<string | null> {
  let uid = s.user_id;
  if (uid) {
    const { error } = await db.auth.admin.updateUserById(uid, { email: s.email, password, email_confirm: true });
    if (error) return /already|exists|registered/i.test(error.message) ? `${s.email} is already used by another login.` : error.message;
  } else {
    const { data, error } = await db.auth.admin.createUser({ email: s.email, password, email_confirm: true, user_metadata: { roll_no: s.roll_no } });
    if (error || !data.user) return /already|exists|registered/i.test(error?.message ?? "") ? `${s.email} is already used by another login.` : (error?.message ?? "Could not create the login.");
    uid = data.user.id;
  }
  const p = await db.from("profiles").upsert({ id: uid, role: "student", full_name: s.full_name, must_change_password: true });
  if (p.error) return p.error.message;
  if (!s.user_id) {
    const l = await db.from("students").update({ user_id: uid }).eq("id", s.id);
    if (l.error) return l.error.message;
  }
  return null;
}

/**
 * Gives students a login (their email + a random password) and emails it.
 * Bulk: students who haven't been sent login details yet. One roll number: always (new password).
 */
export async function sendStudentLogins(
  db: SupabaseClient,
  opts: { dept?: string | null; section?: string | null; roll?: string | null; reset?: boolean; onlyIfNew?: boolean },
): Promise<LoginResult> {
  const empty: LoginResult = { sent: 0, failed: 0, skipped: 0, waiting: 0, lastSent: null, errors: [] };
  if (!emailConfig().ready) return { ...empty, error: "Email is not set up yet. Add BREVO_API_KEY and EMAIL_FROM_ADDRESS in Vercel." };

  let q = db
    .from("students")
    .select("id, roll_no, full_name, email, user_id, class:classes(section, department:departments(code, name, is_locked))")
    .eq("status", "active")
    .not("email", "is", null)
    .limit(5000);
  if (opts.roll) q = q.eq("roll_no", opts.roll);
  const { data, error } = await q;
  if (error) return { ...empty, error: error.message };
  const students = ((data ?? []) as unknown as LoginStudent[])
    .filter(
      (s) =>
        !s.class.department.is_locked &&
        (!opts.dept || s.class.department.code === opts.dept) &&
        (!opts.section || s.class.section === opts.section),
    )
    .sort((a, b) => a.roll_no.localeCompare(b.roll_no, undefined, { numeric: true }));
  if (!students.length) return empty;

  // Bulk sends (and auto-sends for new students) skip students whose login email was actually delivered.
  // (An account can exist without a delivered email, e.g. when sending failed — those still get one.)
  const skipExisting = !opts.roll || !!opts.onlyIfNew;
  const done = new Set<string>();
  if (skipExisting) {
    for (let i = 0; i < students.length; i += 150) {
      const { data: logs, error: lErr } = await db
        .from("email_log")
        .select("student_id")
        .eq("kind", "login")
        .eq("status", "sent")
        .in("student_id", students.slice(i, i + 150).map((s) => s.id));
      if (lErr) return { ...empty, error: /kind_check|email_log/.test(lErr.message) ? "Run the email database update in Supabase first." : lErr.message };
      for (const l of logs ?? []) done.add(l.student_id as string);
    }
  }
  const due = students.filter((s) => !done.has(s.id));
  const room = Math.max(0, EMAIL_DAILY_LIMIT - (await sentToday(db)));
  const batch = due.slice(0, room);

  const site = siteUrl().toString();
  const allResults: { s: LoginStudent; err: string | null }[] = [];
  for (let i = 0; i < batch.length; i += 40) {
    const chunk = batch.slice(i, i + 40);
    const chunkRes = await pool(chunk, 6, async (s) => {
      const password = generatePassword();
      const setErr = await setStudentLogin(db, s, password);
      if (setErr) return { s, err: setErr };
      const m = renderLoginEmail({ name: s.full_name, roll: s.roll_no, email: s.email, password, site, reset: !!s.user_id || !!opts.reset });
      const err = await sendEmail({ to: { email: s.email, name: s.full_name }, subject: m.subject, html: m.html, text: m.text, tag: "login" });
      return { s, err };
    });
    allResults.push(...chunkRes);
    const rows = chunkRes.map(({ s, err }) => ({ student_id: s.id, email: s.email, kind: "login", status: err ? "failed" : "sent", error: err }));
    if (rows.length) {
      const { error: insErr } = await db.from("email_log").insert(rows);
      if (insErr) console.error("email_log insert:", insErr.message);
    }
  }

  const succeeded = allResults.filter((r) => !r.err);
  const failed = allResults.filter((r) => r.err);
  const last = succeeded[succeeded.length - 1]?.s;
  return {
    sent: succeeded.length,
    failed: failed.length,
    skipped: students.length - due.length,
    waiting: due.length - batch.length,
    lastSent: last ? { roll: last.roll_no, department: last.class.department.name } : null,
    errors: [...new Set(failed.map((f) => `${f.s.roll_no}: ${f.err}`))].slice(0, 3),
  };
}

/** Auto-email login details when a new student is added (never fails the caller; cron retries if daily limit is full). */
export async function autoSendStudentLogin(db: SupabaseClient, roll: string): Promise<boolean> {
  if (!emailConfig().ready) return false;
  try {
    const res = await sendStudentLogins(db, { roll, onlyIfNew: true });
    return res.sent > 0;
  } catch (e) {
    console.error("autoSendStudentLogin:", (e as Error).message);
    return false;
  }
}
