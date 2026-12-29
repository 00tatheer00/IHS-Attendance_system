import type { Metadata } from "next";
import Link from "next/link";
import {
  CalendarCheck2Icon,
  CalendarClockIcon,
  CheckCircle2Icon,
  ChevronRightIcon,
  ContactRoundIcon,
  EyeIcon,
  FileTextIcon,
  TriangleAlertIcon,
} from "lucide-react";
import { requireStaff } from "@/lib/auth";
import { createAdminClient } from "@/lib/supabase/server";
import { getStudentAttendance } from "@/lib/student-attendance";
import { canMiss, classesNeeded } from "@/lib/portal";
import { STUDENT_SELECT, toCardStudents } from "@/lib/students";
import type { StudentWithClass } from "@/lib/types";
import { MIN_ATTENDANCE_PCT } from "@/config/institute";
import { nowInPK, timetableForStudent } from "@/config/timetable";
import { deptTheme } from "@/lib/dept-theme";
import { pct } from "@/lib/format";
import { PageHeader } from "@/components/common/page-header";
import { ProgressRing } from "@/components/attendance/progress-ring";
import { percentTone } from "@/components/attendance/status-badge";
import { StudentAvatar } from "@/components/students/student-avatar";
import { PortalFeesBanner, type StudentFeeItem } from "@/components/portal/fee-slip-card";
import { cn } from "@/lib/utils";

export const metadata: Metadata = { title: "Student Portal Preview" };

export default async function StudentPreviewPage({ searchParams }: { searchParams: Promise<{ roll?: string }> }) {
  await requireStaff();
  const sp = await searchParams;
  const admin = createAdminClient();

  const { data: sampleList } = await admin
    .from("students")
    .select("roll_no, full_name")
    .eq("status", "active")
    .order("roll_no")
    .limit(40);

  const targetRoll = sp.roll?.trim().toUpperCase() || (sampleList?.[0]?.roll_no as string | undefined) || "";
  const { data: stuData } = targetRoll
    ? await admin.from("students").select(STUDENT_SELECT).eq("roll_no", targetRoll).eq("status", "active").maybeSingle()
    : { data: null };

  const student = stuData as unknown as StudentWithClass | null;

  if (!student) {
    return (
      <>
        <PageHeader title="Student Portal Preview" description="Preview how the student portal looks for a demo student." />
        <div className="surface rounded-2xl p-6 text-sm text-muted-foreground">No active students found to preview.</div>
      </>
    );
  }

  const [att, [card], { data: fees }] = await Promise.all([
    getStudentAttendance(admin, student.id),
    toCardStudents(admin, [student]),
    admin
      .from("student_fees")
      .select("id, title, fee_type, amount, due_date, status, slip_path, reject_reason, receipt_no")
      .eq("student_id", student.id)
      .order("created_at", { ascending: false }),
  ]);

  const counted = att.total.present + att.total.absent;
  const need = classesNeeded(att.total.present, counted, MIN_ATTENDANCE_PCT);
  const spare = canMiss(att.total.present, counted, MIN_ATTENDANCE_PCT);
  const theme = deptTheme(student.class.department.code);
  const { day: todayDay } = nowInPK();
  const todayClasses = timetableForStudent(student.class.department.code, student.class.section).filter((s) => s.day === todayDay);

  return (
    <>
      <PageHeader
        title="Student Portal Preview"
        description="Live demo view of what a signed-in student sees on /portal."
        actions={
          <form method="GET" className="flex items-center gap-2">
            <select
              name="roll"
              defaultValue={student.roll_no}
              className="h-9 rounded-xl border bg-background px-3 text-xs font-medium"
            >
              {(sampleList ?? []).map((s) => (
                <option key={s.roll_no as string} value={s.roll_no as string}>
                  {s.roll_no as string} · {s.full_name as string}
                </option>
              ))}
            </select>
            <button type="submit" className="h-9 rounded-xl bg-primary px-3 text-xs font-semibold text-primary-foreground">
              Preview
            </button>
          </form>
        }
      />

      <div className="mx-auto max-w-lg space-y-5 rounded-3xl border bg-muted/20 p-4">
        <div className="flex items-center gap-2 rounded-2xl bg-indigo-50 px-3.5 py-2 text-xs font-medium text-indigo-800">
          <EyeIcon className="size-4 shrink-0" />
          Demo previewing as <b className="font-mono">{student.roll_no}</b> ({student.full_name})
        </div>

        <PortalFeesBanner fees={(fees ?? []) as StudentFeeItem[]} overallPct={att.overall} />

        {/* Profile banner */}
        <section className={cn("relative overflow-hidden rounded-3xl px-5 pt-5 pb-20 text-white shadow-xl shadow-black/15", theme.hero)}>
          <div className="pointer-events-none absolute -top-16 -right-10 size-56 rounded-full bg-white/15 blur-3xl" />
          <p className="relative text-sm text-white/80">Hello 👋</p>
          <div className="relative mt-3 flex items-center gap-4">
            <StudentAvatar photoUrl={card?.photoUrl ?? null} gender={student.gender} name={student.full_name} className="size-16 rounded-2xl ring-4 ring-white/30" />
            <div className="min-w-0">
              <h2 className="truncate text-xl font-bold tracking-tight">{student.full_name}</h2>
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
        <section className="surface relative mx-1 -mt-16 flex flex-col items-center rounded-3xl px-5 pt-6 pb-5">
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
            <div className="px-2">
              <div className="tabular text-xl font-bold text-indigo-600">{att.total.total}</div>
              <div className="text-[11px] font-medium text-muted-foreground">Classes</div>
            </div>
            <div className="px-2">
              <div className="tabular text-xl font-bold text-emerald-600">{att.total.present}</div>
              <div className="text-[11px] font-medium text-muted-foreground">Present</div>
            </div>
            <div className="px-2">
              <div className="tabular text-xl font-bold text-rose-600">{att.total.absent}</div>
              <div className="text-[11px] font-medium text-muted-foreground">Absent</div>
            </div>
          </div>
        </section>

        {/* Quick links */}
        <div className="grid grid-cols-2 gap-3">
          <div className="surface flex items-center gap-3 rounded-2xl p-3.5">
            <span className={cn("flex size-10 items-center justify-center rounded-xl text-white", theme.solid)}>
              <ContactRoundIcon className="size-5" />
            </span>
            <span className="min-w-0">
              <span className="block text-sm font-semibold">ID card</span>
              <span className="block truncate text-xs text-muted-foreground">View & download</span>
            </span>
          </div>
          <div className="surface flex items-center gap-3 rounded-2xl p-3.5">
            <span className="flex size-10 items-center justify-center rounded-xl bg-linear-to-br from-indigo-500 to-indigo-600 text-white">
              <CalendarCheck2Icon className="size-5" />
            </span>
            <span className="min-w-0">
              <span className="block text-sm font-semibold">History</span>
              <span className="block truncate text-xs text-muted-foreground">Every class</span>
            </span>
          </div>
          <div className="surface col-span-2 flex items-center justify-between gap-3 rounded-2xl p-3.5">
            <span className="flex min-w-0 items-center gap-3">
              <span className="flex size-10 shrink-0 items-center justify-center rounded-xl bg-linear-to-br from-amber-500 to-orange-500 text-white">
                <CalendarClockIcon className="size-5" />
              </span>
              <span className="min-w-0">
                <span className="block text-sm font-semibold">Class timetable</span>
                <span className="block truncate text-xs text-muted-foreground">
                  {todayClasses.length ? `Today: ${todayClasses.map((c) => `${c.timeLabel} (${c.title})`).join(", ")}` : "Weekly schedule (Mon–Thu)"}
                </span>
              </span>
            </span>
            <ChevronRightIcon className="size-4 shrink-0 text-muted-foreground" />
          </div>
          <div className="surface col-span-2 flex items-center justify-between gap-3 rounded-2xl p-3.5">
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
          </div>
        </div>

        {/* By subject */}
        {att.courses.length > 0 && (
          <section className="space-y-2">
            <h3 className="px-1 text-sm font-semibold">By subject</h3>
            <div className="space-y-2">
              {att.courses.map((c) => (
                <div key={c.offering_id} className="surface flex items-center justify-between gap-3 rounded-2xl px-4 py-3 text-sm">
                  <div className="min-w-0">
                    <div className="truncate font-medium">
                      <span className="font-mono text-xs text-muted-foreground">{c.subject_code}</span> {c.subject_name}
                    </div>
                    <div className="text-xs text-muted-foreground">
                      {c.stats.present}/{c.stats.present + c.stats.absent} present
                    </div>
                  </div>
                  <span className={cn("rounded-full px-2.5 py-0.5 text-xs font-bold", percentTone(c.stats.percentage, MIN_ATTENDANCE_PCT))}>
                    {pct(c.stats.percentage)}
                  </span>
                </div>
              ))}
            </div>
          </section>
        )}

        <div className="text-center">
          <Link href={`/dashboard/students/${student.id}`} className="text-xs font-medium text-primary hover:underline">
            Open student record in dashboard →
          </Link>
        </div>
      </div>
    </>
  );
}
