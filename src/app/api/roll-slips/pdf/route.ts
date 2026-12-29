import { NextResponse, type NextRequest } from "next/server";
import { getViewer } from "@/lib/auth";
import { createAdminClient } from "@/lib/supabase/server";
import { MIN_ATTENDANCE_PCT } from "@/config/institute";
import { todayPK } from "@/lib/format";
import { generateRollSlipsPdf, type RollSlipStudent, type RollSlipSubjectRow } from "@/lib/roll-slip-pdf";

interface StudentDbRow {
  id: string;
  roll_no: string;
  full_name: string;
  father_name: string | null;
  cnic: string | null;
  qr_token: string;
  photo_path: string | null;
  class_id: string;
  class: {
    department_id: string;
    batch_id: string;
    section: string | null;
    department: { code: string; name: string };
    batch: { name: string };
  };
}

async function photoAsDataUrl(admin: ReturnType<typeof createAdminClient>, path: string | null): Promise<string | null> {
  if (!path) return null;
  try {
    const { data } = await admin.storage.from("student-photos").download(path);
    if (!data) return null;
    const buf = Buffer.from(await data.arrayBuffer());
    return `data:${data.type || "image/jpeg"};base64,${buf.toString("base64")}`;
  } catch {
    return null;
  }
}

/**
 * Generates printable A4 Roll No Slip PDF:
 * - Student: downloads own slip (blocked if any unpaid/pending/rejected fee OR overall attendance < 75%)
 * - Admin: ?dept=...&batch=...&section=...&schedule=... downloads bulk PDF for all eligible students
 */
export async function GET(req: NextRequest) {
  const viewer = await getViewer();
  if (!viewer) return NextResponse.json({ error: "Not signed in" }, { status: 401 });

  const admin = createAdminClient();
  const p = req.nextUrl.searchParams;
  const scheduleId = p.get("schedule");
  const singleStudentId = p.get("student");
  const includeAll = p.get("includeAll") === "1";

  let students: StudentDbRow[] = [];
  if (viewer.profile.role === "student") {
    const { data } = await admin
      .from("students")
      .select("id, roll_no, full_name, father_name, cnic, qr_token, photo_path, class_id, class:classes(department_id, batch_id, section, department:departments(code, name), batch:batches(name))")
      .eq("user_id", viewer.userId)
      .eq("status", "active")
      .maybeSingle();
    if (!data) return NextResponse.json({ error: "Student not found" }, { status: 404 });
    students = [data as unknown as StudentDbRow];
  } else if (viewer.profile.role === "admin") {
    if (singleStudentId) {
      const { data } = await admin
        .from("students")
        .select("id, roll_no, full_name, father_name, cnic, qr_token, photo_path, class_id, class:classes(department_id, batch_id, section, department:departments(code, name), batch:batches(name))")
        .eq("id", singleStudentId)
        .eq("status", "active")
        .maybeSingle();
      if (!data) return NextResponse.json({ error: "Student not found" }, { status: 404 });
      students = [data as unknown as StudentDbRow];
    } else {
      const deptId = p.get("dept");
      const batchId = p.get("batch");
      const section = p.get("section");
      let cq = admin.from("classes").select("id");
      if (deptId) cq = cq.eq("department_id", deptId);
      if (batchId) cq = cq.eq("batch_id", batchId);
      if (section) cq = cq.eq("section", section);
      const { data: classes } = await cq;
      const classIds = (classes ?? []).map((c) => c.id as string);
      if (!classIds.length) return NextResponse.json({ error: "No matching classes" }, { status: 404 });

      const { data } = await admin
        .from("students")
        .select("id, roll_no, full_name, father_name, cnic, qr_token, photo_path, class_id, class:classes(department_id, batch_id, section, department:departments(code, name), batch:batches(name))")
        .eq("status", "active")
        .in("class_id", classIds)
        .order("roll_no");
      students = (data ?? []) as unknown as StudentDbRow[];
    }
  } else {
    return NextResponse.json({ error: "Only administrators or students can download roll slips." }, { status: 403 });
  }

  if (!students.length) return NextResponse.json({ error: "No students found" }, { status: 404 });
  const ids = students.map((s) => s.id);

  const [{ data: fees }, { data: stats }] = await Promise.all([
    admin.from("student_fees").select("student_id, status").in("student_id", ids),
    admin.from("student_course_stats").select("student_id, present, absent").in("student_id", ids),
  ]);

  const unpaidSet = new Set<string>();
  for (const f of (fees ?? []) as { student_id: string; status: string }[]) {
    if (f.status !== "paid") unpaidSet.add(f.student_id);
  }

  const attMap = new Map<string, { present: number; counted: number }>();
  for (const s of (stats ?? []) as { student_id: string; present: number; absent: number }[]) {
    const cur = attMap.get(s.student_id) ?? { present: 0, counted: 0 };
    cur.present += Number(s.present);
    cur.counted += Number(s.present) + Number(s.absent);
    attMap.set(s.student_id, cur);
  }

  const pctOf = (id: string) => {
    const a = attMap.get(id);
    if (!a || a.counted === 0) return 100; // no classes held yet
    return Math.round((a.present / a.counted) * 100);
  };

  const allowIneligible = viewer.profile.role === "admin" && (Boolean(singleStudentId) || includeAll);
  const eligible = allowIneligible ? students : students.filter((s) => !unpaidSet.has(s.id) && pctOf(s.id) >= MIN_ATTENDANCE_PCT);
  if (!eligible.length) {
    return NextResponse.json(
      { error: `No eligible students (requires all fees Paid and attendance >= ${MIN_ATTENDANCE_PCT}%).` },
      { status: 403 },
    );
  }

  // Load matching exam schedule (either requested or active for first student's class)
  const first = eligible[0]!;
  let schedQuery = admin.from("exam_schedules").select("id, title, session_label, instructions").eq("is_active", true);
  if (scheduleId) {
    schedQuery = schedQuery.eq("id", scheduleId);
  } else {
    schedQuery = schedQuery.eq("department_id", first.class.department_id).eq("batch_id", first.class.batch_id);
  }
  const { data: scheds } = await schedQuery.order("created_at", { ascending: false }).limit(1);
  const sched = (scheds?.[0] ?? null) as { id: string; title: string; session_label: string | null; instructions: string | null } | null;

  let scheduleRows: RollSlipSubjectRow[] = [];
  if (sched) {
    const { data: items } = await admin
      .from("exam_schedule_items")
      .select("exam_date, time_label, room, subject:subjects(code, name)")
      .eq("schedule_id", sched.id)
      .order("exam_date")
      .order("sort_order");
    scheduleRows = ((items ?? []) as unknown as { exam_date: string; time_label: string; room: string | null; subject: { code: string; name: string } }[]).map(
      (i) => ({
        code: i.subject.code,
        name: i.subject.name,
        examDate: i.exam_date,
        timeLabel: i.time_label,
        room: i.room,
      }),
    );
  }

  // Fallback to enrolled subjects if no datesheet items yet
  const payloadStudents: { student: RollSlipStudent; rows: RollSlipSubjectRow[] }[] = [];
  for (const s of eligible) {
    let rows = scheduleRows;
    if (!rows.length) {
      const { data: enr } = await admin
        .from("enrollments")
        .select("offering:course_offerings(subject:subjects(code, name))")
        .eq("student_id", s.id);
      rows = ((enr ?? []) as unknown as { offering: { subject: { code: string; name: string } } | null }[])
        .filter((e) => e.offering)
        .map((e) => ({ code: e.offering!.subject.code, name: e.offering!.subject.name }));
    }
    const photoDataUrl = await photoAsDataUrl(admin, s.photo_path);
    payloadStudents.push({
      student: {
        roll_no: s.roll_no,
        full_name: s.full_name,
        father_name: s.father_name,
        cnic: s.cnic,
        department: s.class.department.name,
        section: s.class.section,
        batch: s.class.batch.name,
        qr_token: s.qr_token,
        attendancePct: pctOf(s.id),
        feesCleared: !unpaidSet.has(s.id),
        photoDataUrl,
      },
      rows,
    });
  }

  const pdf = await generateRollSlipsPdf({
    examTitle: sched?.title || "Semester Examination",
    sessionLabel: sched?.session_label || null,
    instructions: sched?.instructions || null,
    issuedDate: todayPK(),
    students: payloadStudents,
  });

  const filename =
    eligible.length === 1 ? `roll-slip-${eligible[0]!.roll_no}.pdf` : `roll-slips-${first.class.department.code}-${todayPK()}.pdf`;
  return new NextResponse(new Uint8Array(pdf), {
    headers: {
      "Content-Type": "application/pdf",
      "Content-Disposition": `inline; filename="${filename}"`,
    },
  });
}
