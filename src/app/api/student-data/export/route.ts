import { NextResponse, type NextRequest } from "next/server";
import ExcelJS from "exceljs";
import { getViewer } from "@/lib/auth";
import { fetchAll, getMyClasses } from "@/lib/queries";
import { fmtDate, fmtTime, todayPK } from "@/lib/format";
import { INSTITUTE } from "@/config/institute";
import type { ClassRow } from "@/lib/types";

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

const BRAND = "FF2E1A8A";
const COLUMNS = [
  { header: "#", width: 5 },
  { header: "Roll No", width: 15 },
  { header: "Name", width: 28 },
  { header: "Father Name", width: 26 },
  { header: "Gender", width: 9 },
  { header: "CNIC / B-Form", width: 17 },
  { header: "Mobile", width: 14 },
  { header: "Email", width: 32 },
  { header: "Department", width: 20 },
  { header: "Section", width: 9 },
  { header: "Batch", width: 11 },
  { header: "Form", width: 11 },
  { header: "Submitted on", width: 22 },
];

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

  const wb = new ExcelJS.Workbook();
  wb.creator = `${INSTITUTE.shortName} Attendance`;
  const label = (c: ClassRow) => `${c.department.name}${c.section ? ` ${c.section}` : ""}`;

  // Group rows: whole export → by department; one department → by section; one section → single sheet
  const groupKey = (c: ClassRow) => (!deptCode ? c.department.code : c.section ?? "");
  const groups = new Map<string, { title: string; rows: Row[] }>();
  for (const r of rows) {
    const c = classById.get(r.class_id)!;
    const k = groupKey(c);
    const title = !deptCode ? c.department.name : section || !c.section ? label(c) : `Section ${c.section}`;
    const g = groups.get(k) ?? { title, rows: [] };
    g.rows.push(r);
    groups.set(k, g);
  }
  const sortedGroups = [...groups.values()].sort((a, b) => a.title.localeCompare(b.title));

  // Summary (whole institute or a department with several sections)
  if (sortedGroups.length > 1 || !deptCode) {
    const ws = wb.addWorksheet("Summary", { views: [{ state: "frozen", ySplit: 4 }] });
    ws.columns = [{ width: 26 }, { width: 10 }, { width: 12 }, { width: 10 }, { width: 13 }];
    ws.addRow([`${INSTITUTE.name} — Student data`]).font = { bold: true, size: 14, color: { argb: BRAND } };
    ws.addRow([`${deptCode ? classes[0]!.department.name : "All departments"} · downloaded ${fmtDate(new Date())}`]).font = { color: { argb: "FF666666" } };
    ws.addRow([]);
    styleHeader(ws.addRow(["Class", "Students", "Submitted", "Pending", "Submitted %"]));
    const perClass = new Map<string, { name: string; total: number; done: number }>();
    for (const r of rows) {
      const c = classById.get(r.class_id)!;
      const e = perClass.get(c.id) ?? { name: label(c), total: 0, done: 0 };
      e.total++;
      if (r.info_submitted_at) e.done++;
      perClass.set(c.id, e);
    }
    let total = 0;
    let done = 0;
    for (const e of [...perClass.values()].sort((a, b) => a.name.localeCompare(b.name))) {
      ws.addRow([e.name, e.total, e.done, e.total - e.done, e.total ? Math.round((100 * e.done) / e.total) : 0]);
      total += e.total;
      done += e.done;
    }
    const t = ws.addRow(["Total", total, done, total - done, total ? Math.round((100 * done) / total) : 0]);
    t.font = { bold: true };
    t.eachCell((cell) => (cell.border = { top: { style: "thin" } }));
  }

  const used = new Set<string>(["Summary"]);
  for (const g of sortedGroups) {
    let name = g.title.replace(/[\\/?*[\]:]/g, " ").slice(0, 31);
    for (let i = 2; used.has(name); i++) name = `${g.title.slice(0, 28)} ${i}`;
    used.add(name);
    const ws = wb.addWorksheet(name, { views: [{ state: "frozen", ySplit: 1 }] });
    ws.columns = COLUMNS.map((c) => ({ width: c.width }));
    styleHeader(ws.addRow(COLUMNS.map((c) => c.header)));
    g.rows.forEach((r, i) => {
      const c = classById.get(r.class_id)!;
      const row = ws.addRow([
        i + 1,
        r.roll_no,
        r.full_name,
        r.father_name ?? "",
        r.gender ? r.gender[0]!.toUpperCase() + r.gender.slice(1) : "",
        r.cnic ?? "",
        r.phone ?? "",
        r.email ?? "",
        c.department.name,
        c.section ?? "",
        c.batch.name,
        r.info_submitted_at ? "Submitted" : "Pending",
        r.info_submitted_at ? `${fmtDate(r.info_submitted_at)}, ${fmtTime(r.info_submitted_at)}` : "",
      ]);
      row.getCell(12).font = { bold: true, color: { argb: r.info_submitted_at ? "FF2E7D32" : "FFC62828" } };
    });
    ws.autoFilter = { from: { row: 1, column: 1 }, to: { row: 1, column: COLUMNS.length } };
  }

  const buf = await wb.xlsx.writeBuffer();
  const scope = deptCode ? `${deptCode}${section ? `-${section}` : ""}` : "all";
  return new NextResponse(new Uint8Array(buf), {
    headers: {
      "Content-Type": "application/vnd.openxmlformats-officedocument.spreadsheetml.sheet",
      "Content-Disposition": `attachment; filename="student-data-${scope}-${todayPK()}.xlsx"`,
    },
  });
}

function styleHeader(row: ExcelJS.Row) {
  row.eachCell((c) => {
    c.font = { bold: true, color: { argb: "FFFFFFFF" } };
    c.fill = { type: "pattern", pattern: "solid", fgColor: { argb: BRAND } };
  });
}
