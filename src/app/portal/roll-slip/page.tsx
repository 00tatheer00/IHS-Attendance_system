import type { Metadata } from "next";
import Link from "next/link";
import { ArrowLeftIcon, CheckCircle2Icon, FileDownIcon, LockIcon, ShieldAlertIcon } from "lucide-react";
import { getPortalStudent } from "@/lib/portal";
import { getStudentAttendance } from "@/lib/student-attendance";
import { createAdminClient } from "@/lib/supabase/server";
import { MIN_ATTENDANCE_PCT } from "@/config/institute";
import { fmtDate } from "@/lib/format";
import { cn } from "@/lib/utils";
import { PortalFeesBanner, type StudentFeeItem } from "@/components/portal/fee-slip-card";

export const metadata: Metadata = { title: "Roll No Slip" };

export default async function PortalRollSlipPage() {
  const { supabase, student } = await getPortalStudent();
  const admin = createAdminClient();

  const [att, { data: fees }, { data: schedules }] = await Promise.all([
    getStudentAttendance(supabase, student.id),
    admin
      .from("student_fees")
      .select("id, title, fee_type, amount, due_date, status, slip_path, reject_reason, receipt_no")
      .eq("student_id", student.id)
      .order("created_at", { ascending: false }),
    admin
      .from("exam_schedules")
      .select("id, title, session_label, instructions, items:exam_schedule_items(id, exam_date, time_label, room, subject:subjects(code, name))")
      .eq("department_id", student.class.department.id)
      .eq("batch_id", student.class.batch.id)
      .eq("is_active", true)
      .order("created_at", { ascending: false })
      .limit(1),
  ]);

  const feeList = (fees ?? []) as StudentFeeItem[];
  const unpaidCount = feeList.filter((f) => f.status !== "paid").length;
  const lowAttendance = att.overall !== null && att.overall < MIN_ATTENDANCE_PCT;
  const eligible = unpaidCount === 0 && !lowAttendance;
  const sched = (schedules?.[0] ?? null) as unknown as {
    id: string;
    title: string;
    session_label: string | null;
    instructions: string | null;
    items: { id: string; exam_date: string; time_label: string; room: string | null; subject: { code: string; name: string } }[];
  } | null;

  return (
    <div className="space-y-5">
      <div className="flex items-center gap-2">
        <Link href="/portal" className="inline-flex size-9 items-center justify-center rounded-xl border hover:bg-muted">
          <ArrowLeftIcon className="size-4" />
        </Link>
        <div>
          <h1 className="text-xl font-semibold tracking-tight">Examination Roll No Slip</h1>
          <p className="text-sm text-muted-foreground">
            {student.roll_no} · BS {student.class.department.name}
            {student.class.section ? ` (Section ${student.class.section})` : ""}
          </p>
        </div>
      </div>

      <PortalFeesBanner fees={feeList} overallPct={att.overall} />

      {/* Visual Roll No Slip Card Preview */}
      <section className="surface relative overflow-hidden rounded-3xl border">
        <div className="bg-hero px-5 py-3.5 text-white">
          <div className="text-[11px] font-medium text-indigo-100/85">Institute of Health Sciences · University of Peshawar</div>
          <div className="text-sm font-bold tracking-wide">EXAMINATION ROLL NUMBER SLIP</div>
        </div>
        <div className={cn("grid gap-3 p-4 text-xs sm:grid-cols-2", !eligible && "select-none opacity-65 blur-[1px]")}>
          <div>
            <span className="text-muted-foreground">Roll Number:</span>{" "}
            <b className="font-mono text-sm text-foreground">{student.roll_no}</b>
          </div>
          <div>
            <span className="text-muted-foreground">Student Name:</span>{" "}
            <b className="text-foreground">{student.full_name}</b>
          </div>
          <div>
            <span className="text-muted-foreground">Department:</span>{" "}
            <b className="text-foreground">
              BS {student.class.department.name}
              {student.class.section ? ` (Sec ${student.class.section})` : ""}
            </b>
          </div>
          <div>
            <span className="text-muted-foreground">Batch:</span>{" "}
            <b className="text-foreground">{student.class.batch.name}</b>
          </div>
        </div>
        {!eligible && (
          <div className="pointer-events-none absolute inset-x-0 bottom-0 top-14 flex items-center justify-center bg-background/40 backdrop-blur-[1px]">
            <span className="inline-flex items-center gap-1.5 rounded-full bg-rose-600 px-3.5 py-1.5 text-xs font-bold text-white shadow-lg">
              <LockIcon className="size-3.5" /> LOCKED UNTIL CLEARANCE
            </span>
          </div>
        )}
      </section>

      <section className="surface rounded-3xl p-5">
        <div className="flex flex-wrap items-center justify-between gap-3">
          <div>
            <h2 className="font-semibold">{sched?.title || "Semester Examination"}</h2>
            {sched?.session_label && <p className="text-xs text-muted-foreground">{sched.session_label}</p>}
          </div>
          {eligible ? (
            <a
              href="/api/roll-slips/pdf"
              target="_blank"
              rel="noreferrer"
              className="pressable bg-brand-gradient inline-flex h-10 items-center gap-2 rounded-xl px-4 text-sm font-semibold text-white shadow-sm"
            >
              <FileDownIcon className="size-4" /> Download / Print PDF
            </a>
          ) : (
            <span
              title="Download locked — Clear remaining fees & maintain ≥ 75% attendance to unlock your Roll No Slip."
              className="group relative inline-flex min-h-10 cursor-not-allowed items-center gap-1.5 rounded-xl bg-rose-50 px-3.5 py-2 text-xs font-semibold text-rose-700 ring-1 ring-rose-200 dark:bg-rose-950/40 dark:text-rose-300 dark:ring-rose-900"
            >
              <LockIcon className="size-3.5 shrink-0" />
              Download Locked —{" "}
              {unpaidCount > 0 && lowAttendance
                ? `Unpaid fees & Attendance below ${MIN_ATTENDANCE_PCT}%`
                : unpaidCount > 0
                  ? `Pay ${unpaidCount} remaining fee${unpaidCount === 1 ? "" : "s"}`
                  : `Attendance below ${MIN_ATTENDANCE_PCT}%`}
              <span className="pointer-events-none absolute right-0 -bottom-10 z-20 hidden w-64 rounded-xl bg-foreground px-3 py-1.5 text-[11px] font-medium text-background shadow-lg group-hover:block">
                Fee clear aur ≥ {MIN_ATTENDANCE_PCT}% attendance ke baad download unlock hoga.
              </span>
            </span>
          )}
        </div>

        <div className="mt-4 grid gap-2 sm:grid-cols-2">
          <div className="flex items-center gap-2.5 rounded-2xl border p-3 text-sm">
            {unpaidCount === 0 ? (
              <CheckCircle2Icon className="size-4 shrink-0 text-emerald-600" />
            ) : (
              <ShieldAlertIcon className="size-4 shrink-0 text-rose-600" />
            )}
            <span>Fee Clearance: {unpaidCount === 0 ? "All Paid" : `${unpaidCount} Pending`}</span>
          </div>
          <div className="flex items-center gap-2.5 rounded-2xl border p-3 text-sm">
            {!lowAttendance ? (
              <CheckCircle2Icon className="size-4 shrink-0 text-emerald-600" />
            ) : (
              <ShieldAlertIcon className="size-4 shrink-0 text-rose-600" />
            )}
            <span>
              Attendance: {att.overall === null ? "No classes yet" : `${att.overall}%`} (Min {MIN_ATTENDANCE_PCT}%)
            </span>
          </div>
        </div>

        <div className="mt-5">
          <h3 className="mb-2 text-xs font-semibold tracking-wider text-muted-foreground uppercase">
            {sched?.items?.length ? "Exam Datesheet" : "Enrolled Subjects"}
          </h3>
          {sched?.items?.length ? (
            <div className="divide-y overflow-hidden rounded-2xl border">
              {sched.items
                .slice()
                .sort((a, b) => a.exam_date.localeCompare(b.exam_date))
                .map((item) => (
                  <div key={item.id} className="flex flex-wrap items-center justify-between gap-2 px-3.5 py-2.5 text-sm">
                    <div>
                      <span className="font-mono text-xs font-bold text-primary">{item.subject.code}</span>{" "}
                      <span className="font-medium">{item.subject.name}</span>
                    </div>
                    <div className="text-xs text-muted-foreground">
                      {fmtDate(item.exam_date)} · {item.time_label}
                      {item.room ? ` · ${item.room}` : ""}
                    </div>
                  </div>
                ))}
            </div>
          ) : (
            <div className="divide-y overflow-hidden rounded-2xl border">
              {att.courses.map((c) => (
                <div key={c.offering_id} className="flex items-center justify-between px-3.5 py-2.5 text-sm">
                  <span>
                    <span className="font-mono text-xs font-bold text-primary">{c.subject_code}</span>{" "}
                    <span className="font-medium">{c.subject_name}</span>
                  </span>
                  <span className="text-xs text-muted-foreground">Date TBA</span>
                </div>
              ))}
            </div>
          )}
        </div>
      </section>
    </div>
  );
}
