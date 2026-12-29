import type { Metadata } from "next";
import Link from "next/link";
import { CalendarCheck2Icon, CalendarClockIcon, CheckCircle2Icon, ChevronRightIcon, ContactRoundIcon, FileTextIcon, ReceiptIcon, TriangleAlertIcon } from "lucide-react";
import { getPortalStudent, canMiss, classesNeeded } from "@/lib/portal";
import { getStudentAttendance } from "@/lib/student-attendance";
import { toCardStudents } from "@/lib/students";
import { pct, todayPK } from "@/lib/format";
import { MIN_ATTENDANCE_PCT } from "@/config/institute";
import type { AttendanceStatus } from "@/lib/types";
import { ProgressRing } from "@/components/attendance/progress-ring";
import { AttendanceHistory } from "@/components/attendance/attendance-history";
import { MonthCalendar } from "@/components/attendance/month-calendar";
import { percentTone } from "@/components/attendance/status-badge";
import { StudentAvatar } from "@/components/students/student-avatar";
import { InstallPrompt } from "@/components/pwa/install-prompt";
import { PushOptIn } from "@/components/pwa/push-opt-in";
import { FollowAuthor } from "@/components/common/follow-author";
import { nowInPK, timetableForStudent } from "@/config/timetable";
import { deptTheme } from "@/lib/dept-theme";
import { LiveRefresh } from "./live-refresh";
import { cn } from "@/lib/utils";

export const metadata: Metadata = { title: "My attendance" };

function greeting() {
  const h = Number(new Intl.DateTimeFormat("en-GB", { hour: "numeric", hour12: false, timeZone: "Asia/Karachi" }).format(new Date()));
  return h < 12 ? "Good morning" : h < 17 ? "Good afternoon" : "Good evening";
}

export default async function PortalHome() {
  const { supabase, student, accessToken } = await getPortalStudent();
  const [att, [card], { data: unpaidFees }] = await Promise.all([
    getStudentAttendance(supabase, student.id),
    toCardStudents(supabase, [student]),
    supabase.from("student_fees").select("amount").eq("student_id", student.id).neq("status", "paid"),
  ]);
  const unpaidCount = unpaidFees?.length ?? 0;
  const unpaidTotal = (unpaidFees ?? []).reduce((s, f) => s + Number(f.amount), 0);
  const counted = att.total.present + att.total.absent;
  const need = classesNeeded(att.total.present, counted, MIN_ATTENDANCE_PCT);
  const spare = canMiss(att.total.present, counted, MIN_ATTENDANCE_PCT);
  const codes = new Map(att.courses.map((c) => [c.offering_id, c.subject_code]));
  const theme = deptTheme(student.class.department.code);
  const days = new Map<string, AttendanceStatus[]>();
  for (const h of att.history) days.set(h.session.session_date, [...(days.get(h.session.session_date) ?? []), h.status]);
  const month = todayPK().slice(0, 7);
  const { day: todayDay } = nowInPK();
  const todayClasses = timetableForStudent(student.class.department.code, student.class.section).filter((s) => s.day === todayDay);

  return (
    <div className="space-y-5">
      <LiveRefresh studentId={student.id} accessToken={accessToken} />

      {/* Profile banner */}
      <section className={cn("relative overflow-hidden rounded-3xl px-5 pt-5 pb-20 text-white shadow-xl shadow-black/15", theme.hero)}>
        <div className="pointer-events-none absolute -top-16 -right-10 size-56 rounded-full bg-white/15 blur-3xl" />
        <p className="relative text-sm text-white/80">{greeting()} 👋</p>
        <div className="relative mt-3 flex items-center gap-4">
          <StudentAvatar photoUrl={card?.photoUrl ?? null} gender={student.gender} name={student.full_name} className="size-16 rounded-2xl ring-4 ring-white/30" />
          <div className="min-w-0">
            <h1 className="truncate text-xl font-bold tracking-tight">{student.full_name}</h1>
            <p className="truncate text-sm text-white/85">
              <span className="font-mono font-semibold">{student.roll_no}</span>
            </p>
            <p className="truncate text-xs text-white/75">
              BS {student.class.department.name}
              {student.class.section ? ` · Section ${student.class.section}` : ""} · {student.class.batch.name}
            </p>
          </div>
        </div>
      </section>

      {/* Overall attendance */}
      <section className="surface anim-fade-up relative mx-1 -mt-16 flex flex-col items-center rounded-3xl px-5 pt-6 pb-5">
        <ProgressRing value={att.overall} min={MIN_ATTENDANCE_PCT} />
        <div
          className={cn(
            "mt-4 flex items-center gap-2 rounded-full px-3.5 py-1.5 text-center text-sm font-semibold",
            att.overall == null ? "bg-muted text-muted-foreground" : need === 0 ? "bg-success/12 text-success" : "bg-destructive/10 text-destructive",
          )}
        >
          {att.overall == null ? (
            "No classes recorded yet"
          ) : need === 0 ? (
            <>
              <CheckCircle2Icon className="size-4 shrink-0" />
              {spare > 0 ? `On track — you can miss ${spare} more class${spare === 1 ? "" : "es"}` : "On track — don’t miss the next class"}
            </>
          ) : (
            <>
              <TriangleAlertIcon className="size-4 shrink-0" />
              Attend the next {need} class{need === 1 ? "" : "es"} to reach {MIN_ATTENDANCE_PCT}%
            </>
          )}
        </div>
        <div className="mt-5 grid w-full grid-cols-3 divide-x rounded-2xl bg-muted/60 py-3 text-center">
          <Tile label="Classes" value={att.total.total} className="text-indigo-600" />
          <Tile label="Present" value={att.total.present} className="text-emerald-600" />
          <Tile label="Absent" value={att.total.absent} className="text-rose-600" />
        </div>
        {att.total.excused > 0 && <p className="mt-2 text-xs text-muted-foreground">{att.total.excused} on approved leave (not counted)</p>}
        {unpaidCount > 0 && (
          <Link
            href="/portal/roll-slip"
            className="mt-3 inline-flex items-center gap-1.5 rounded-full bg-rose-50 px-3 py-1 text-xs font-semibold text-rose-700 ring-1 ring-rose-200 transition-colors hover:bg-rose-100"
          >
            <ReceiptIcon className="size-3.5" />
            {unpaidCount} fee{unpaidCount === 1 ? "" : "s"} due (Rs. {unpaidTotal.toLocaleString()}) · Tap to upload →
          </Link>
        )}
      </section>

      {/* Quick links */}
      <div className="grid grid-cols-2 gap-3">
        <Link href="/portal/card" prefetch={false} className="surface lift pressable flex items-center gap-3 rounded-2xl p-3.5">
          <span className={cn("flex size-10 items-center justify-center rounded-xl text-white", theme.solid)}>
            <ContactRoundIcon className="size-5" />
          </span>
          <span className="min-w-0">
            <span className="block text-sm font-semibold">ID card</span>
            <span className="block truncate text-xs text-muted-foreground">View & download</span>
          </span>
        </Link>
        <Link href="/portal/history" prefetch={false} className="surface lift pressable flex items-center gap-3 rounded-2xl p-3.5">
          <span className="flex size-10 items-center justify-center rounded-xl bg-linear-to-br from-indigo-500 to-indigo-600 text-white">
            <CalendarCheck2Icon className="size-5" />
          </span>
          <span className="min-w-0">
            <span className="block text-sm font-semibold">History</span>
            <span className="block truncate text-xs text-muted-foreground">Every class</span>
          </span>
        </Link>
        <Link href="/portal/timetable" prefetch={false} className="surface lift pressable col-span-2 flex items-center justify-between gap-3 rounded-2xl p-3.5">
          <span className="flex min-w-0 items-center gap-3">
            <span className="flex size-10 shrink-0 items-center justify-center rounded-xl bg-linear-to-br from-amber-500 to-orange-500 text-white">
              <CalendarClockIcon className="size-5" />
            </span>
            <span className="min-w-0">
              <span className="block text-sm font-semibold">Class timetable</span>
              <span className="block truncate text-xs text-muted-foreground">
                {todayClasses.length
                  ? `Today: ${todayClasses.map((c) => `${c.timeLabel} (${c.title})`).join(", ")}`
                  : "Weekly schedule (Mon–Thu)"}
              </span>
            </span>
          </span>
          <ChevronRightIcon className="size-4 shrink-0 text-muted-foreground" />
        </Link>
        <Link href="/portal/roll-slip" prefetch={false} className="surface lift pressable col-span-2 flex items-center justify-between gap-3 rounded-2xl p-3.5">
          <span className="flex min-w-0 items-center gap-3">
            <span className="flex size-10 shrink-0 items-center justify-center rounded-xl bg-linear-to-br from-emerald-500 to-teal-600 text-white">
              <FileTextIcon className="size-5" />
            </span>
            <span className="min-w-0">
              <span className="block text-sm font-semibold">Roll No Slip & Fees</span>
              <span className="block truncate text-xs text-muted-foreground">Upload fee slip, check dues & print exam slip</span>
            </span>
          </span>
          <ChevronRightIcon className="size-4 shrink-0 text-muted-foreground" />
        </Link>
      </div>

      {/* By subject */}
      {att.courses.length > 0 && (
        <section className="space-y-2">
          <h2 className="px-1 text-sm font-semibold">By subject</h2>
          <div className="stagger space-y-2">
            {att.courses.map((c) => {
              const attended = c.stats.present + c.stats.absent;
              const p = c.stats.percentage;
              return (
                <div key={c.offering_id} className="surface rounded-2xl p-4">
                  <div className="flex items-center justify-between gap-3">
                    <div className="min-w-0">
                      <div className="truncate font-semibold">{c.subject_name}</div>
                      <div className="truncate text-xs text-muted-foreground">
                        {c.stats.present} of {attended} attended{c.teacher ? ` · ${c.teacher}` : ""}
                      </div>
                    </div>
                    <div className={cn("tabular shrink-0 text-xl font-bold", percentTone(p, MIN_ATTENDANCE_PCT))}>{pct(p)}</div>
                  </div>
                  <div className="relative mt-3 h-2 overflow-hidden rounded-full bg-muted">
                    <div
                      className={cn("h-full rounded-full", p == null ? "bg-muted" : p < MIN_ATTENDANCE_PCT ? "bg-destructive" : "bg-success")}
                      style={{ width: `${p ?? 0}%` }}
                    />
                    <div className="absolute inset-y-0 w-0.5 bg-foreground/30" style={{ left: `${MIN_ATTENDANCE_PCT}%` }} title={`${MIN_ATTENDANCE_PCT}% required`} />
                  </div>
                </div>
              );
            })}
          </div>
        </section>
      )}

      {/* This month */}
      {att.history.length > 0 && (
        <section className="space-y-2">
          <div className="flex items-center justify-between px-1">
            <h2 className="text-sm font-semibold">This month</h2>
            <div className="flex gap-3 text-xs text-muted-foreground">
              <span className="flex items-center gap-1">
                <span className="size-2.5 rounded-full bg-success" /> Present
              </span>
              <span className="flex items-center gap-1">
                <span className="size-2.5 rounded-full bg-destructive" /> Absent
              </span>
              <span className="flex items-center gap-1">
                <span className="size-2.5 rounded-full bg-warning" /> Leave
              </span>
            </div>
          </div>
          <MonthCalendar month={month} days={days} />
        </section>
      )}

      <InstallPrompt />
      <PushOptIn />

      <section>
        <div className="mb-2 flex items-center justify-between px-1">
          <h2 className="text-sm font-semibold">Recent classes</h2>
          {att.history.length > 5 && (
            <Link href="/portal/history" prefetch={false} className="flex items-center text-sm font-medium text-brand">
              See all <ChevronRightIcon className="size-4" />
            </Link>
          )}
        </div>
        <AttendanceHistory
          items={att.history.slice(0, 5)}
          subjectCode={att.courses.length > 1 ? (o) => codes.get(o) : undefined}
          emptyText="Your attendance will appear here after your first class."
        />
      </section>

      <FollowAuthor />
    </div>
  );
}

function Tile({ label, value, className }: { label: string; value: number; className?: string }) {
  return (
    <div>
      <div className={cn("tabular text-2xl font-bold", className)}>{value}</div>
      <div className="text-xs text-muted-foreground">{label}</div>
    </div>
  );
}
