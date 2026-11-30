import { NextResponse, type NextRequest } from "next/server";
import { getViewer } from "@/lib/auth";
import { fetchAll, getMyClasses } from "@/lib/queries";
import { todayPK } from "@/lib/format";
import { buildStudentWorkbook, type ExcelGroup } from "@/lib/student-data-excel";

interface Row {
  roll_no: string;
  full_name: string;
  father_name: string | null;
  gender: string | null;
  cnic: string | null;
  phone: string | null;
  email: string | null;
  info_submitted_at: string | null;
  class_id: string;
}

/**
 * Student data as Excel. ?dept=CAR → that department (one sheet per section);
 * ?dept=CAR&section=A → one section; no params → everything (summary + one
 * sheet per department). Staff only; teachers get only their own classes.
 */
export async function GET(req: NextRequest) {
  const viewer = await getViewer();
  if (!viewer || viewer.profile.role === "student") return NextResponse.json({ error: "Not allowed" }, { status: 403 });
  const { supabase, profile } = viewer;

  const p = req.nextUrl.searchParams;
  const deptCode = p.get("dept")?.toUpperCase() || null;
  const section = p.get("section")?.toUpperCase() || null;

  const classes = (await getMyClasses(supabase, profile.role === "admin")).filter(
    (c) => !c.department.is_locked && (!deptCode || c.department.code === deptCode) && (!section || c.section === section),
  );
  if (!classes.length) return NextResponse.json({ error: "No students found" }, { status: 404 });
  const classById = new Map(classes.map((c) => [c.id, c]));

  let rows: Row[];
  try {
    rows = await fetchAll<Row>((a, b) =>
      supabase
        .from("students")
        .select("roll_no, full_name, father_name, gender, cnic, phone, email, info_submitted_at, class_id")
        .eq("status", "active")
        .in("class_id", [...classById.keys()])
        .range(a, b),
    );
  } catch (e) {
    return NextResponse.json({ error: (e as Error).message }, { status: 500 });
  }
  rows.sort((a, b) => a.roll_no.localeCompare(b.roll_no, undefined, { numeric: true }));

  // Whole export → one sheet per department; one department → per section; one section → single sheet
  const groups = new Map<string, ExcelGroup>();
  for (const r of rows) {
    const c = classById.get(r.class_id)!;
    const key = !deptCode ? c.department.code : (c.section ?? "");
    const title = !deptCode || !c.section ? c.department.name : `${c.department.name} — Section ${c.section}`;
    const g = groups.get(key) ?? { title, students: [] };
    g.students.push({ ...r, department: c.department.name, section: c.section, batch: c.batch.name });
    groups.set(key, g);
  }
  const list = [...groups.values()].sort((a, b) => a.title.localeCompare(b.title));
  const deptName = deptCode ? classes[0]!.department.name : null;
  const heading = !deptName ? "Student Data — All Departments" : section ? `${deptName} — Section ${section}` : `${deptName} — Student Data`;
  const buf = await buildStudentWorkbook({ heading, groups: list, withSummary: !deptCode || list.length > 1 });
  const scope = deptCode ? `${deptCode}${section ? `-${section}` : ""}` : "all";
  return new NextResponse(new Uint8Array(buf), {
    headers: {
      "Content-Type": "application/vnd.openxmlformats-officedocument.spreadsheetml.sheet",
      "Content-Disposition": `attachment; filename="student-data-${scope}-${todayPK()}.xlsx"`,
    },
  });
}

