import type { Metadata } from "next";
import Link from "next/link";
import { AlertTriangleIcon, BookOpenIcon, CalendarCheckIcon, ChevronRightIcon, UploadIcon, UsersIcon } from "lucide-react";
import { requireStaff } from "@/lib/auth";
import { getOfferings, getOfferingSummaries, getClassSizes } from "@/lib/queries";
import { getSessions } from "@/lib/sessions";
import { resolvePeriod } from "@/lib/periods";
import { fmtDay, fmtTime, pct, shortClassName } from "@/lib/format";
import { deptTheme } from "@/lib/dept-theme";
import { MIN_ATTENDANCE_PCT } from "@/config/institute";
import { StatCard } from "@/components/common/stat-card";
import { LinkButton } from "@/components/common/link-button";
import { percentTone } from "@/components/attendance/status-badge";
import { StartSessionForm } from "./sessions/start-session-form";
import { ShareLink } from "@/components/common/share-link";
import { AddStudentDialog } from "./students/add-student-dialog";

export const metadata: Metadata = { title: "Home" };

function greeting() {
  const h = Number(new Intl.DateTimeFormat("en-GB", { hour: "numeric", hour12: false, timeZone: "Asia/Karachi" }).format(new Date()));
  return h < 12 ? "Good morning" : h < 17 ? "Good afternoon" : "Good evening";
}

export default async function DashboardHome() {
  const { supabase, profile } = await requireStaff();
  const week = resolvePeriod("week");
  const isAdmin = profile.role === "admin";
  const [allOfferings, summaries, classSizes, sessions, { data: risk }, { data: batches }, { data: departments }] = await Promise.all([
    getOfferings(supabase),
    getOfferingSummaries(supabase),
    getClassSizes(supabase),
    getSessions(supabase, { from: week.from!, limit: 200 }),
    supabase
      .from("student_course_stats")
      .select("student_id, offering_id, total, present, percentage, student:students(full_name, roll_no, status)")
      .lt("percentage", MIN_ATTENDANCE_PCT)
      .gte("total", 3)
      .order("percentage")
      .limit(8),
    isAdmin ? supabase.from("batches").select("id, name, session_label").order("created_at", { ascending: false }) : { data: null },
    isAdmin ? supabase.from("departments").select("code, name, is_locked, has_sections").order("code") : { data: null },
  ]);
  const offerings = allOfferings.filter((o) => o.is_active);
  const addStudent = isAdmin && batches?.length && departments?.length ? <AddStudentDialog big batches={batches} departments={departments} /> : null;

  const firstName = profile.full_name.split(" ")[0];
  const totalStudents = [...classSizes.values()].reduce((a, b) => a + b, 0);
  const label = new Map(allOfferings.map((o) => [o.id, `${o.subject.code} · ${shortClassName(o.class)}`]));
  const held = sessions.filter((s) => s.status !== "cancelled");

  const deptClassesMap = new Map<string, { code: string; name: string; count: number }>();
  let totalClasses = 0;
  for (const o of allOfferings) {
    const count = summaries.get(o.id)?.sessions ?? 0;
    totalClasses += count;
    const dept = o.class.department;
    const cur = deptClassesMap.get(dept.code) ?? { code: dept.code, name: dept.name, count: 0 };
    cur.count += count;
    deptClassesMap.set(dept.code, cur);
  }
  const deptClasses = [...deptClassesMap.values()].sort((a, b) => a.code.localeCompare(b.code));
  const weekRate = (() => {
    const done = held.filter((s) => s.status === "closed");
    const p = done.reduce((a, s) => a + s.present, 0);
    const d = done.reduce((a, s) => a + s.enrolled - s.excused, 0);
    return d ? (100 * p) / d : null;
  })();

  // Onboarding: guide first-time setup in order.
  if (!totalStudents || !offerings.length) {
    return (
      <>
        <h1 className="text-2xl font-semibold tracking-tight">{greeting()}, {firstName}</h1>
        <p className="mt-1 text-sm text-muted-foreground">Let’s get your classes ready. It takes about five minutes.</p>
        {addStudent && <div className="mt-4 [&_button]:bg-primary [&_button]:text-primary-foreground [&_button]:hover:bg-primary/90">{addStudent}</div>}
        <ol className="mt-6 space-y-3">
          <Step n={1} done={totalStudents > 0} title="Import your students" text="Upload the class list (Excel or PDF). You’ll review it before saving." href="/dashboard/import" icon={<UploadIcon />} />
          <Step n={2} done={offerings.length > 0} title="Add ICT to your classes" text="Pick the classes you teach; students are enrolled automatically." href="/dashboard/courses" icon={<BookOpenIcon />} />
          <Step n={3} done={false} title="Print ID cards" text="9 cards per A4 sheet, double-sided, with each student’s QR code." href="/dashboard/id-cards" icon={<UsersIcon />} />
        </ol>
      </>
    );
  }

  const open = sessions.filter((s) => s.status === "open");
  type Risk = { student_id: string; offering_id: string; total: number; present: number; percentage: number; student: { full_name: string; roll_no: string; status: string } };

  return (
    <>
      <section className="bg-hero relative mb-5 overflow-hidden rounded-3xl p-5 text-white shadow-2xl shadow-indigo-950/25">
        <div className="pointer-events-none absolute inset-0 bg-[linear-gradient(to_right,rgb(255_255_255/0.04)_1px,transparent_1px),linear-gradient(to_bottom,rgb(255_255_255/0.04)_1px,transparent_1px)] bg-size-[22px_22px] [mask-image:radial-gradient(ellipse_at_top_right,black,transparent_70%)]" />
        <div className="relative">
          <div className="flex items-start justify-between gap-3">
            <div className="min-w-0">
              <p className="text-sm text-indigo-100/80">{greeting()} 👋</p>
              <h1 className="truncate text-2xl font-bold tracking-tight">{firstName}</h1>
            </div>
            {addStudent}
          </div>
          <div className="mt-4 flex flex-wrap gap-2 text-xs font-medium">
            <span className="rounded-full bg-white/10 px-3 py-1 ring-1 ring-white/15 backdrop-blur">{totalStudents} students</span>
            <span className="rounded-full bg-white/10 px-3 py-1 ring-1 ring-white/15 backdrop-blur">{offerings.length} courses</span>
            <span className="rounded-full bg-white/10 px-3 py-1 ring-1 ring-white/15 backdrop-blur">
              {held.length ? `${held.length} class${held.length === 1 ? "" : "es"} this week` : "No classes yet this week"}
            </span>
          </div>
        </div>
      </section>

      {open.map((s) => (
        <div key={s.id} className="surface mb-4 flex flex-col gap-3 rounded-2xl border border-emerald-200 bg-linear-to-r from-emerald-50 to-white p-4 sm:flex-row sm:items-center">
          <div className="flex min-w-0 flex-1 items-center gap-3">
            <span className="relative flex size-3 shrink-0">
              <span className="absolute inline-flex size-full animate-ping rounded-full bg-success opacity-60" />
              <span className="relative inline-flex size-3 rounded-full bg-success" />
            </span>
            <div className="min-w-0 flex-1">
              <div className="truncate font-medium">Class in progress — {label.get(s.offering_id)}</div>
              <div className="text-sm text-muted-foreground">{s.present} of {s.enrolled} present · started {fmtTime(s.started_at)}</div>
            </div>
          </div>
          <div className="flex shrink-0 gap-2">
            <LinkButton href={`/dashboard/sessions/${s.id}`} variant="outline" size="sm">
              Mark P / A
            </LinkButton>
            <LinkButton href={`/scan/${s.id}`} size="sm">
              Resume scan →
            </LinkButton>
          </div>
        </div>
      ))}

      <section className="mb-5 space-y-2.5">
        <div className="flex items-center justify-between px-0.5">
          <h2 className="text-xs font-semibold tracking-wider text-muted-foreground uppercase">Classes overview</h2>
          <Link href="/dashboard/sessions" className="text-xs font-medium text-brand hover:underline">All classes</Link>
        </div>
        <div className="grid grid-cols-2 gap-3 sm:grid-cols-3 lg:grid-cols-6">
          <Link href="/dashboard/sessions" className="block">
            <StatCard
              label="Total classes"
              value={totalClasses}
              hint={`${held.length} this week`}
              icon={<CalendarCheckIcon />}
              tone="brand"
            />
          </Link>
          {deptClasses.map((d) => {
            const theme = deptTheme(d.code);
            return (
              <Link key={d.code} href="/dashboard/sessions" className={`surface lift block rounded-2xl p-4 ${theme.ring}`}>
                <div className="flex items-center justify-between gap-2">
                  <span className={`rounded-md px-2 py-0.5 font-mono text-[11px] font-semibold ${theme.soft}`}>{d.code}</span>
                </div>
                <div className="tabular mt-2 text-2xl font-bold tracking-tight">{d.count}</div>
                <div className="mt-1 truncate text-xs text-muted-foreground">BS {d.name}</div>
              </Link>
            );
          })}
        </div>
      </section>

      <StartSessionForm offerings={offerings.map((o) => ({ id: o.id, label: `${o.subject.code} — ${shortClassName(o.class)}` }))} />

      <div className="my-6 grid grid-cols-2 gap-3 lg:grid-cols-4">
        <StatCard label="Students" value={totalStudents} icon={<UsersIcon />} tone="info" />
        <StatCard label="Courses" value={offerings.length} icon={<BookOpenIcon />} tone="brand" />
        <StatCard label="Classes this week" value={held.length} icon={<CalendarCheckIcon />} tone="warning" />
        <StatCard
          label="Attendance this week"
          value={<span className={percentTone(weekRate, MIN_ATTENDANCE_PCT)}>{pct(weekRate)}</span>}
          icon={<CalendarCheckIcon />}
          tone="success"
        />
      </div>

      <ShareLink />

      <div className="mt-5 grid gap-5 lg:grid-cols-2">
        <section className="surface rounded-2xl">
          <div className="flex items-center justify-between border-b px-4 py-3">
            <h2 className="font-medium">This week</h2>
            <Link href="/dashboard/sessions" className="text-sm text-brand hover:underline">All classes</Link>
          </div>
          {held.length ? (
            <ul className="divide-y">
              {held.slice(0, 6).map((s) => (
                <li key={s.id}>
                  <Link href={`/dashboard/sessions/${s.id}`} className="flex items-center gap-3 px-4 py-2.5 hover:bg-muted/50">
                    <div className="w-24 text-sm">{fmtDay(s.session_date)}</div>
                    <div className="min-w-0 flex-1 truncate text-sm">{label.get(s.offering_id)}</div>
                    <div className="tabular text-sm font-medium">{s.present}<span className="text-muted-foreground">/{s.enrolled}</span></div>
                    <ChevronRightIcon className="size-4 text-muted-foreground/60" />
                  </Link>
                </li>
              ))}
            </ul>
          ) : (
            <p className="p-6 text-sm text-muted-foreground">Start a class above and it will show up here.</p>
          )}
        </section>

        <section className="surface rounded-2xl">
          <div className="flex items-center justify-between border-b px-4 py-3">
            <h2 className="flex items-center gap-2 font-medium">
              <AlertTriangleIcon className="size-4 text-warning-foreground" /> Below {MIN_ATTENDANCE_PCT}%
            </h2>
            <Link href="/dashboard/reports" className="text-sm text-brand hover:underline">Reports</Link>
          </div>
          {(risk as unknown as Risk[] | null)?.length ? (
            <ul className="divide-y">
              {(risk as unknown as Risk[]).filter((r) => r.student?.status === "active").map((r) => (
                <li key={r.student_id + r.offering_id}>
                  <Link href={`/dashboard/students/${r.student_id}`} className="flex items-center gap-3 px-4 py-2.5 hover:bg-muted/50">
                    <div className="min-w-0 flex-1">
                      <div className="truncate text-sm font-medium">{r.student.full_name}</div>
                      <div className="truncate text-xs text-muted-foreground">
                        {r.student.roll_no} · {label.get(r.offering_id) ?? ""} · {r.present}/{r.total}
                      </div>
                    </div>
                    <span className={`tabular font-semibold ${percentTone(Number(r.percentage), MIN_ATTENDANCE_PCT)}`}>{pct(Number(r.percentage))}</span>
                  </Link>
                </li>
              ))}
            </ul>
          ) : (
            <p className="p-6 text-sm text-muted-foreground">Nobody is below the minimum. 👏</p>
          )}
        </section>
      </div>
    </>
  );
}

function Step({ n, done, title, text, href, icon }: { n: number; done: boolean; title: string; text: string; href: string; icon: React.ReactNode }) {
  return (
    <li className="flex items-center gap-4 surface rounded-2xl p-4">
      <span className={`flex size-9 shrink-0 items-center justify-center rounded-full text-sm font-semibold ${done ? "bg-success text-success-foreground" : "bg-brand-soft text-brand"}`}>
        {done ? "✓" : n}
      </span>
      <div className="min-w-0 flex-1">
        <div className={`font-medium ${done ? "text-muted-foreground line-through" : ""}`}>{title}</div>
        <div className="text-sm text-muted-foreground">{text}</div>
      </div>
      {!done && (
        <LinkButton href={href} variant="outline">
          {icon} Open
        </LinkButton>
      )}
    </li>
  );
}
