import type { Metadata } from "next";
import { redirect } from "next/navigation";
import { requireStaff } from "@/lib/auth";
import { createAdminClient } from "@/lib/supabase/server";
import { MIN_ATTENDANCE_PCT } from "@/config/institute";
import { PageHeader } from "@/components/common/page-header";
import { RollSlipsPanel, type EligibilityRow, type ScheduleRow } from "./roll-slips-panel";

export const metadata: Metadata = { title: "Roll No Slips & Exam Datesheet" };

export default async function RollSlipsPage() {
  const { profile } = await requireStaff();
  if (profile.role !== "admin") redirect("/dashboard");

  const admin = createAdminClient();
  const [{ data: schedules }, { data: students }, { data: fees }, { data: stats }, { data: departments }, { data: batches }, { data: subjects }] =
    await Promise.all([
      admin
        .from("exam_schedules")
        .select(
          "id, title, session_label, department_id, batch_id, section, department:departments(code, name), batch:batches(name), items:exam_schedule_items(id, exam_date, time_label, room, subject:subjects(code, name))",
        )
        .order("created_at", { ascending: false }),
      admin
        .from("students")
        .select("id, roll_no, full_name, class:classes(department_id, batch_id, section, department:departments(code))")
        .eq("status", "active")
        .order("roll_no"),
      admin.from("student_fees").select("student_id, status"),
      admin.from("student_course_stats").select("student_id, present, absent"),
      admin.from("departments").select("id, code, name").order("code"),
      admin.from("batches").select("id, name").order("created_at"),
      admin.from("subjects").select("id, code, name").order("code"),
    ]);

  const unpaidMap = new Map<string, number>();
  for (const f of (fees ?? []) as { student_id: string; status: string }[]) {
    if (f.status !== "paid") unpaidMap.set(f.student_id, (unpaidMap.get(f.student_id) ?? 0) + 1);
  }

  const attMap = new Map<string, { present: number; counted: number }>();
  for (const s of (stats ?? []) as { student_id: string; present: number; absent: number }[]) {
    const cur = attMap.get(s.student_id) ?? { present: 0, counted: 0 };
    cur.present += Number(s.present);
    cur.counted += Number(s.present) + Number(s.absent);
    attMap.set(s.student_id, cur);
  }

  type Stu = { id: string; roll_no: string; full_name: string; class: { department_id: string; batch_id: string; section: string | null; department: { code: string } } };
  const eligibility: EligibilityRow[] = ((students ?? []) as unknown as Stu[]).map((s) => {
    const unpaidCount = unpaidMap.get(s.id) ?? 0;
    const a = attMap.get(s.id);
    const attendancePct = !a || a.counted === 0 ? null : Math.round((a.present / a.counted) * 100);
    const eligible = unpaidCount === 0 && (attendancePct === null || attendancePct >= MIN_ATTENDANCE_PCT);
    return {
      id: s.id,
      roll_no: s.roll_no,
      full_name: s.full_name,
      department_id: s.class.department_id,
      batch_id: s.class.batch_id,
      dept_code: s.class.department.code,
      section: s.class.section,
      unpaidCount,
      attendancePct,
      eligible,
    };
  });

  return (
    <>
      <PageHeader
        title="Roll No Slips & Exam Datesheet"
        description="Manage exam schedules and print Roll No Slips for students with cleared fees and >= 75% attendance."
      />
      <RollSlipsPanel
        schedules={(schedules ?? []) as unknown as ScheduleRow[]}
        students={eligibility}
        departments={departments ?? []}
        batches={batches ?? []}
        subjects={subjects ?? []}
      />
    </>
  );
}
