import { INSTITUTE, MIN_ATTENDANCE_PCT } from "@/config/institute";

/** Classes in a row needed to reach `min`% (same formula as the student portal). */
function classesNeeded(present: number, counted: number, min: number) {
  const r = min / 100;
  if (counted === 0 || present / counted >= r) return 0;
  return Math.ceil((r * counted - present) / (1 - r));
}

export interface ReportCourse {
  code: string;
  name: string;
  present: number;
  absent: number;
  excused: number;
  total: number;
  /** null until a class has counted */
  percentage: number | null;
}

export interface StudentReport {
  studentId: string;
  roll: string;
  name: string;
  email: string;
  department: string;
  section: string | null;
  batch: string;
  courses: ReportCourse[];
  present: number;
  counted: number;
  /** overall %, null when no class has counted yet */
  overall: number | null;
}

export const isLow = (r: StudentReport) => r.overall !== null && r.overall < MIN_ATTENDANCE_PCT;

const esc = (s: string) => s.replace(/[&<>"']/g, (c) => ({ "&": "&amp;", "<": "&lt;", ">": "&gt;", '"': "&quot;", "'": "&#39;" })[c]!);
const pctText = (p: number | null) => (p === null ? "—" : `${Math.round(p)}%`);
const tone = (p: number | null) => (p === null ? "#6b7280" : p < MIN_ATTENDANCE_PCT ? "#b91c1c" : "#15803d");

/**
 * Attendance report email (HTML + plain text). Table layout with inline styles
 * so it looks right in Gmail, Outlook and phone mail apps.
 */
export function renderReportEmail(r: StudentReport, opts: { kind: "report" | "weekly" | "warning"; siteUrl: string; today: string }) {
  const low = isLow(r);
  const need = classesNeeded(r.present, r.counted, MIN_ATTENDANCE_PCT);
  const first = r.name.split(" ")[0] ?? r.name;
  const cls = `BS ${r.department}${r.section ? ` · Section ${r.section}` : ""} · ${r.batch}`;
  const subject =
    opts.kind === "warning" || low
      ? `⚠️ Low attendance: ${pctText(r.overall)} — ${r.roll}`
      : `${opts.kind === "weekly" ? "Weekly attendance" : "Attendance report"}: ${pctText(r.overall)} — ${r.roll}`;

  const rows = r.courses
    .map(
      (c) => `<tr>
        <td style="padding:10px 12px;border-top:1px solid #eef0f4;font-size:14px;color:#111827"><b>${esc(c.code)}</b><br><span style="font-size:12px;color:#6b7280">${esc(c.name)}</span></td>
        <td align="center" style="padding:10px 6px;border-top:1px solid #eef0f4;font-size:14px;color:#15803d">${c.present}</td>
        <td align="center" style="padding:10px 6px;border-top:1px solid #eef0f4;font-size:14px;color:#b91c1c">${c.absent}</td>
        <td align="center" style="padding:10px 6px;border-top:1px solid #eef0f4;font-size:14px;color:#a16207">${c.excused}</td>
        <td align="right" style="padding:10px 12px;border-top:1px solid #eef0f4;font-size:15px;font-weight:700;color:${tone(c.percentage)}">${pctText(c.percentage)}</td>
      </tr>`,
    )
    .join("");

  const warning = low
    ? `<tr><td style="padding:0 24px 8px"><div style="background:#fef2f2;border:1px solid #fecaca;border-radius:12px;padding:14px 16px;color:#991b1b;font-size:14px;line-height:1.5">
        <b>Your attendance is below ${MIN_ATTENDANCE_PCT}%.</b><br>
        Attend the next <b>${need} class${need === 1 ? "" : "es"}</b> without missing any to reach ${MIN_ATTENDANCE_PCT}%. Students below ${MIN_ATTENDANCE_PCT}% may not be allowed to sit the exams.
      </div></td></tr>`
    : r.overall !== null
      ? `<tr><td style="padding:0 24px 8px"><div style="background:#f0fdf4;border:1px solid #bbf7d0;border-radius:12px;padding:14px 16px;color:#166534;font-size:14px">You are on track — keep it up!</div></td></tr>`
      : "";

  const html = `<!doctype html><html><head><meta name="viewport" content="width=device-width,initial-scale=1"><meta charset="utf-8"><title>${esc(subject)}</title></head>
<body style="margin:0;padding:0;background:#f3f4f8;font-family:-apple-system,Segoe UI,Roboto,Helvetica,Arial,sans-serif">
<table role="presentation" width="100%" cellpadding="0" cellspacing="0" style="background:#f3f4f8;padding:24px 12px"><tr><td align="center">
<table role="presentation" width="100%" cellpadding="0" cellspacing="0" style="max-width:560px;background:#ffffff;border-radius:18px;overflow:hidden;border:1px solid #e5e7eb">
  <tr><td style="background:#312e81;background-image:linear-gradient(135deg,#1e1b4b,#4338ca);padding:22px 24px;color:#ffffff">
    <div style="font-size:12px;letter-spacing:.06em;text-transform:uppercase;opacity:.8">${esc(INSTITUTE.name)}</div>
    <div style="font-size:20px;font-weight:700;margin-top:4px">${opts.kind === "weekly" ? "Weekly attendance report" : opts.kind === "warning" ? "Attendance warning" : "Attendance report"}</div>
    <div style="font-size:13px;opacity:.85;margin-top:2px">${esc(opts.today)}</div>
  </td></tr>
  <tr><td style="padding:22px 24px 6px;font-size:15px;color:#111827">Assalam o Alaikum ${esc(first)},<br><span style="color:#6b7280;font-size:13px">${esc(r.roll)} · ${esc(cls)}</span></td></tr>
  <tr><td align="center" style="padding:14px 24px">
    <div style="font-size:44px;font-weight:800;line-height:1;color:${tone(r.overall)}">${pctText(r.overall)}</div>
    <div style="font-size:12px;color:#6b7280;margin-top:6px;text-transform:uppercase;letter-spacing:.06em">Overall attendance · ${r.present} of ${r.counted} classes</div>
  </td></tr>
  ${warning}
  <tr><td style="padding:8px 24px 4px">
    <table role="presentation" width="100%" cellpadding="0" cellspacing="0" style="border:1px solid #eef0f4;border-radius:12px;overflow:hidden">
      <tr style="background:#f9fafb">
        <th align="left" style="padding:9px 12px;font-size:11px;color:#6b7280;text-transform:uppercase;letter-spacing:.05em">Course</th>
        <th style="padding:9px 6px;font-size:11px;color:#6b7280">P</th><th style="padding:9px 6px;font-size:11px;color:#6b7280">A</th><th style="padding:9px 6px;font-size:11px;color:#6b7280">L</th>
        <th align="right" style="padding:9px 12px;font-size:11px;color:#6b7280">%</th>
      </tr>
      ${rows || `<tr><td colspan="5" style="padding:14px 12px;font-size:13px;color:#6b7280">No classes recorded yet.</td></tr>`}
    </table>
    <div style="font-size:11px;color:#9ca3af;margin-top:6px">P = present · A = absent · L = leave (leave doesn’t count against you)</div>
  </td></tr>
  <tr><td style="padding:18px 24px 24px;font-size:12px;color:#6b7280;line-height:1.5">
    If anything looks wrong, please tell your teacher.<br>
    <a href="${esc(opts.siteUrl)}" style="color:#4338ca">${esc(opts.siteUrl.replace(/^https?:\/\//, "").replace(/\/$/, ""))}</a>
  </td></tr>
</table>
<div style="font-size:11px;color:#9ca3af;margin-top:12px">${esc(INSTITUTE.name)} · Attendance system</div>
</td></tr></table></body></html>`;

  const text = [
    `Assalam o Alaikum ${first},`,
    `${r.roll} · ${cls}`,
    "",
    `Overall attendance: ${pctText(r.overall)} (${r.present} of ${r.counted} classes)`,
    low ? `Your attendance is below ${MIN_ATTENDANCE_PCT}%. Attend the next ${need} classes without missing any to reach ${MIN_ATTENDANCE_PCT}%.` : "",
    "",
    ...r.courses.map((c) => `${c.code} ${c.name}: ${pctText(c.percentage)} (P ${c.present}, A ${c.absent}, L ${c.excused})`),
    "",
    "If anything looks wrong, please tell your teacher.",
    `${INSTITUTE.name}`,
  ]
    .filter((l, i, a) => !(l === "" && a[i - 1] === ""))
    .join("\n");

  return { subject, html, text };
}
