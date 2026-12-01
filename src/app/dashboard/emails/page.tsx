import type { Metadata } from "next";
import { redirect } from "next/navigation";
import { CheckCircle2Icon, MailIcon, MailWarningIcon, SendIcon, TriangleAlertIcon } from "lucide-react";
import { requireStaff } from "@/lib/auth";
import { createAdminClient } from "@/lib/supabase/server";
import { EMAIL_DAILY_LIMIT, emailConfig } from "@/lib/email/brevo";
import { isLow, renderReportEmail, type StudentReport } from "@/lib/email/report";
import { loadReports, sentToday } from "@/lib/email/send";
import { fmtDate, fmtTime } from "@/lib/format";
import { siteUrl } from "@/config/site";
import { PageHeader } from "@/components/common/page-header";
import { StatCard } from "@/components/common/stat-card";
import { SendEmailsPanel } from "./send-panel";
import { LoginsPanel } from "./logins-panel";

export const metadata: Metadata = { title: "Emails" };
// Server actions on this page send many emails
export const maxDuration = 60;

export default async function EmailsPage({ searchParams }: { searchParams: Promise<{ preview?: string }> }) {
  const { profile } = await requireStaff();
  if (profile.role !== "admin") redirect("/dashboard");
  const sp = await searchParams;
  const cfg = emailConfig();
  const db = createAdminClient();

  let reports: StudentReport[] = [];
  let loadError: string | null = null;
  try {
    reports = await loadReports(db);
  } catch (e) {
    loadError = (e as Error).message;
  }
  const [{ data: log, error: logError }, todayCount] = await Promise.all([
    db.from("email_log").select("id, email, kind, status, error, sent_at, student:students(roll_no, full_name)").order("sent_at", { ascending: false }).limit(40),
    sentToday(db).catch(() => 0),
  ]);
  const needsMigration = !!logError && /email_log/.test(logError.message);
  const { count: withLogin } = await db.from("students").select("id", { count: "exact", head: true }).eq("status", "active").not("email", "is", null).not("user_id", "is", null);

  const low = reports.filter(isLow);
  const departments = [...new Map(reports.map((r) => [r.roll.split("-")[0]!, r.department])).entries()]
    .map(([code, name]) => ({ code, name, sections: [...new Set(reports.filter((r) => r.roll.startsWith(`${code}-`) && r.section).map((r) => r.section!))].sort() }))
    .sort((a, b) => a.name.localeCompare(b.name));

  // Preview: a chosen student, or the first one below 75%, or the first one
  const sample = reports.find((r) => r.roll === sp.preview) ?? low[0] ?? reports[0];
  const preview = sample ? renderReportEmail(sample, { kind: "report", siteUrl: siteUrl().toString(), today: fmtDate(new Date()) }) : null;

  return (
    <>
      <PageHeader title="Emails" description="Email students their login details and attendance reports. Weekly reports also go out automatically." />

      {!cfg.ready && (
        <div className="surface mb-5 flex gap-3 rounded-2xl border-amber-200 bg-amber-50/60 p-4 text-sm">
          <TriangleAlertIcon className="mt-0.5 size-5 shrink-0 text-amber-600" />
          <div>
            <p className="font-semibold">Email is not connected yet</p>
            <p className="mt-1 text-muted-foreground">
              In Vercel → Project → Settings → Environment Variables add <code className="font-mono">BREVO_API_KEY</code> (Brevo → SMTP &amp; API → API keys) and{" "}
              <code className="font-mono">EMAIL_FROM_ADDRESS</code> (a sender email verified in Brevo → Senders), then redeploy.
            </p>
          </div>
        </div>
      )}
      {needsMigration && (
        <div className="surface mb-5 flex gap-3 rounded-2xl border-amber-200 bg-amber-50/60 p-4 text-sm">
          <TriangleAlertIcon className="mt-0.5 size-5 shrink-0 text-amber-600" />
          <p>
            Run <code className="font-mono">supabase/migrations/20261201000000_email_log.sql</code> in Supabase → SQL Editor first.
          </p>
        </div>
      )}
      {loadError && <p className="mb-5 text-sm text-destructive">{loadError}</p>}

      <div className="mb-5 grid grid-cols-2 gap-3 lg:grid-cols-4">
        <StatCard label="Students with email" value={reports.length} icon={<MailIcon />} />
        <StatCard label="Below 75%" value={low.length} tone={low.length ? "danger" : "default"} icon={<MailWarningIcon />} />
        <StatCard label="Sent today" value={`${todayCount} / ${EMAIL_DAILY_LIMIT}`} icon={<SendIcon />} hint="Brevo free plan: 300 a day" />
        <StatCard label="Weekly report" value="Auto" tone="success" icon={<CheckCircle2Icon />} hint="Every day at 9 am, to students not emailed for 6 days" />
      </div>

      <div className="grid gap-5 lg:grid-cols-[1fr_1fr]">
        <div className="space-y-5">
          <LoginsPanel ready={cfg.ready && !needsMigration} departments={departments} withLogin={withLogin ?? 0} total={reports.length} />
          <SendEmailsPanel ready={cfg.ready && !needsMigration} departments={departments} lowCount={low.length} total={reports.length} />
        </div>

        <section className="surface overflow-hidden rounded-2xl">
          <div className="flex items-center justify-between gap-2 border-b px-4 py-3">
            <h2 className="text-sm font-semibold">Preview</h2>
            {sample && (
              <span className="truncate text-xs text-muted-foreground">
                {sample.roll} · {sample.name}
              </span>
            )}
          </div>
          {preview ? (
            <>
              <p className="border-b bg-muted/40 px-4 py-2 text-xs">
                <span className="text-muted-foreground">Subject:</span> <span className="font-medium">{preview.subject}</span>
              </p>
              <iframe title="Email preview" srcDoc={preview.html} className="h-[560px] w-full bg-white" sandbox="" />
            </>
          ) : (
            <p className="p-6 text-sm text-muted-foreground">No student has an email yet. Emails come from the student form.</p>
          )}
        </section>
      </div>

      <section className="surface mt-5 overflow-hidden rounded-2xl">
        <h2 className="border-b px-4 py-3 text-sm font-semibold">Recently sent</h2>
        {log?.length ? (
          <ul className="divide-y text-sm">
            {(log as unknown as { id: number; email: string; kind: string; status: string; error: string | null; sent_at: string; student: { roll_no: string; full_name: string } | null }[]).map((l) => (
              <li key={l.id} className="flex flex-wrap items-center gap-x-3 gap-y-1 px-4 py-2.5">
                <span className={l.status === "sent" ? "text-success" : "text-destructive"}>{l.status === "sent" ? "✓" : "✗"}</span>
                <span className="font-mono text-xs">{l.student?.roll_no ?? "—"}</span>
                <span className="min-w-0 flex-1 truncate">{l.email}</span>
                <span className="rounded-full bg-muted px-2 py-0.5 text-[11px] font-semibold">{l.kind}</span>
                <span className="text-xs text-muted-foreground">
                  {fmtDate(l.sent_at)}, {fmtTime(l.sent_at)}
                </span>
                {l.error && <span className="w-full text-xs text-destructive">{l.error}</span>}
              </li>
            ))}
          </ul>
        ) : (
          <p className="p-4 text-sm text-muted-foreground">No emails sent yet.</p>
        )}
      </section>
    </>
  );
}
