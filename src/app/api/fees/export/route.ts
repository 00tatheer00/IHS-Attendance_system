import { NextResponse, type NextRequest } from "next/server";
import ExcelJS from "exceljs";
import { getViewer } from "@/lib/auth";
import { createAdminClient } from "@/lib/supabase/server";
import { fetchAll } from "@/lib/queries";
import { INSTITUTE, MIN_ATTENDANCE_PCT } from "@/config/institute";
import { fmtDate, todayPK } from "@/lib/format";

interface FeeExportRow {
  id: string;
  title: string;
  fee_type: "semester" | "examination";
  amount: number;
  due_date: string | null;
  status: "unpaid" | "pending" | "paid" | "rejected";
  receipt_no: string | null;
  paid_at: string | null;
  student: {
    id: string;
    roll_no: string;
    full_name: string;
    father_name: string | null;
    phone: string | null;
    email: string | null;
    class: {
      section: string | null;
      department: { code: string; name: string };
      batch: { name: string };
    };
  };
}

/**
 * Exports filtered Fees + Attendance + Exam Eligibility as a styled, colorful Excel workbook.
 * Query params: dept, section, feeType, feeTitle, status (dues|pending|paid|all), q
 */
export async function GET(req: NextRequest) {
  const viewer = await getViewer();
  if (!viewer || viewer.profile.role !== "admin") {
    return NextResponse.json({ error: "Not allowed" }, { status: 403 });
  }

  const p = req.nextUrl.searchParams;
  const dept = p.get("dept")?.trim().toUpperCase() || "";
  const section = p.get("section")?.trim().toUpperCase() || "";
  const feeType = p.get("feeType")?.trim() || "";
  const feeTitle = p.get("feeTitle")?.trim() || "";
  const statusTab = p.get("status")?.trim() || "all";
  const q = p.get("q")?.trim().toLowerCase() || "";

  const admin = createAdminClient();
  const [allFees, stats] = await Promise.all([
    fetchAll<FeeExportRow>((a, b) =>
      admin
        .from("student_fees")
        .select(
          "id, title, fee_type, amount, due_date, status, receipt_no, paid_at, student:students!inner(id, roll_no, full_name, father_name, phone, email, class:classes(section, department:departments(code, name), batch:batches(name)))",
        )
        .order("created_at", { ascending: false })
        .range(a, b) as unknown as PromiseLike<{ data: FeeExportRow[] | null; error: unknown }>,
    ),
    fetchAll<{ student_id: string; present: number; absent: number }>((a, b) =>
      admin
        .from("student_course_stats")
        .select("student_id, present, absent")
        .range(a, b) as unknown as PromiseLike<{ data: { student_id: string; present: number; absent: number }[] | null; error: unknown }>,
    ),
  ]);

  const attMap = new Map<string, { present: number; counted: number }>();
  for (const s of stats) {
    const cur = attMap.get(s.student_id) ?? { present: 0, counted: 0 };
    cur.present += Number(s.present);
    cur.counted += Number(s.present) + Number(s.absent);
    attMap.set(s.student_id, cur);
  }
  const attPctOf = (studentId: string) => {
    const a = attMap.get(studentId);
    if (!a || a.counted === 0) return null;
    return Math.round((a.present / a.counted) * 100);
  };

  // Check if each student has ANY unpaid fee across all fees (for overall exam eligibility)
  const unpaidStudentIds = new Set<string>();
  for (const f of allFees) {
    if (f.status !== "paid") unpaidStudentIds.add(f.student.id);
  }

  const rows = allFees
    .filter((f) => {
      if (dept && f.student.class.department.code !== dept) return false;
      if (section && f.student.class.section !== section) return false;
      if (feeType && f.fee_type !== feeType) return false;
      if (feeTitle && f.title !== feeTitle) return false;
      if (statusTab === "pending" && f.status !== "pending") return false;
      if (statusTab === "dues" && f.status === "paid") return false;
      if (statusTab === "paid" && f.status !== "paid") return false;
      if (q) {
        const hay = `${f.student.roll_no} ${f.student.full_name} ${f.title} ${f.fee_type} ${f.student.class.department.code} ${f.student.class.department.name}`.toLowerCase();
        if (!hay.includes(q)) return false;
      }
      return true;
    })
    .sort((a, b) => a.student.roll_no.localeCompare(b.student.roll_no, undefined, { numeric: true }));

  const wb = new ExcelJS.Workbook();
  wb.creator = `${INSTITUTE.shortName} Attendance & Fees`;

  const BRAND = "FF2E1A8A";
  const SUB_BG = "FFEEF2FF";
  const ZEBRA = "FFF8FAFC";
  const BORDER = { style: "thin" as const, color: { argb: "FFE2E8F0" } };
  const cellBorder = { top: BORDER, bottom: BORDER, left: BORDER, right: BORDER };

  // ---------- Sheet 1: Summary ----------
  const sumWs = wb.addWorksheet("Summary", { views: [{ showGridLines: true }] });
  sumWs.columns = [{ width: 28 }, { width: 16 }, { width: 18 }, { width: 18 }, { width: 18 }, { width: 16 }];
  sumWs.mergeCells("A1:F1");
  const sTitle = sumWs.getCell("A1");
  sTitle.value = `${INSTITUTE.name} — Fees, Attendance & Exam Eligibility Report`;
  sTitle.font = { bold: true, size: 14, color: { argb: "FFFFFFFF" } };
  sTitle.fill = { type: "pattern", pattern: "solid", fgColor: { argb: BRAND } };
  sTitle.alignment = { vertical: "middle", horizontal: "center" };
  sumWs.getRow(1).height = 32;

  const filterSummary = [
    dept ? `Dept: ${dept}` : "All Departments",
    section ? `Section ${section}` : "All Sections",
    feeType ? `Type: ${feeType}` : "All Fee Types",
    feeTitle || "All Fee Titles",
    `Status: ${statusTab.toUpperCase()}`,
  ].join(" · ");
  sumWs.mergeCells("A2:F2");
  const sSub = sumWs.getCell("A2");
  sSub.value = `Generated: ${fmtDate(todayPK())} · Filter: ${filterSummary}`;
  sSub.font = { size: 10, italic: true, color: { argb: "FF312E81" } };
  sSub.fill = { type: "pattern", pattern: "solid", fgColor: { argb: SUB_BG } };
  sSub.alignment = { vertical: "middle", horizontal: "center" };
  sumWs.getRow(2).height = 22;

  let totalDue = 0;
  let totalPaid = 0;
  const deptStats = new Map<string, { name: string; records: number; paid: number; due: number; students: Set<string> }>();
  for (const r of rows) {
    if (r.status === "paid") totalPaid += r.amount;
    else totalDue += r.amount;
    const code = r.student.class.department.code;
    const cur = deptStats.get(code) ?? { name: r.student.class.department.name, records: 0, paid: 0, due: 0, students: new Set() };
    cur.records += 1;
    if (r.status === "paid") cur.paid += r.amount;
    else cur.due += r.amount;
    cur.students.add(r.student.id);
    deptStats.set(code, cur);
  }

  sumWs.addRow([]);
  const kpiHeader = sumWs.addRow(["Total Records", "Total Collected (Rs.)", "Remaining Dues (Rs.)", "Total Amount (Rs.)"]);
  kpiHeader.eachCell((c) => {
    c.font = { bold: true, size: 10, color: { argb: "FFFFFFFF" } };
    c.fill = { type: "pattern", pattern: "solid", fgColor: { argb: "FF4338CA" } };
    c.alignment = { horizontal: "center", vertical: "middle" };
  });
  kpiHeader.height = 22;
  const kpiVal = sumWs.addRow([rows.length, totalPaid, totalDue, totalPaid + totalDue]);
  kpiVal.height = 26;
  kpiVal.eachCell((c, col) => {
    c.font = { bold: true, size: 12, color: { argb: col === 2 ? "FF047857" : col === 3 ? "FFBE123C" : "FF0F172A" } };
    c.alignment = { horizontal: "center", vertical: "middle" };
    if (col > 1) c.numFmt = "#,##0";
    c.border = cellBorder;
  });

  sumWs.addRow([]);
  const dHead = sumWs.addRow(["Department", "Code", "Students", "Fee Records", "Collected (Rs.)", "Remaining Dues (Rs.)"]);
  dHead.height = 24;
  dHead.eachCell((c) => {
    c.font = { bold: true, size: 10, color: { argb: "FFFFFFFF" } };
    c.fill = { type: "pattern", pattern: "solid", fgColor: { argb: BRAND } };
    c.alignment = { horizontal: "center", vertical: "middle" };
  });

  let idx = 0;
  for (const [code, d] of [...deptStats.entries()].sort((a, b) => a[0].localeCompare(b[0]))) {
    const r = sumWs.addRow([d.name, code, d.students.size, d.records, d.paid, d.due]);
    r.height = 20;
    r.eachCell((c, col) => {
      c.border = cellBorder;
      if (idx % 2 === 1) c.fill = { type: "pattern", pattern: "solid", fgColor: { argb: ZEBRA } };
      if (col >= 3) {
        c.alignment = { horizontal: "center", vertical: "middle" };
        if (col >= 5) c.numFmt = "#,##0";
      }
      if (col === 5) c.font = { bold: true, color: { argb: "FF047857" } };
      if (col === 6) c.font = { bold: true, color: { argb: d.due > 0 ? "FFBE123C" : "FF64748B" } };
    });
    idx += 1;
  }

  // ---------- Sheet 2: Detailed Student Fees & Attendance ----------
  const ws = wb.addWorksheet("Fees & Attendance Details", { views: [{ state: "frozen", ySplit: 3 }] });
  ws.columns = [
    { width: 6 },
    { width: 15 },
    { width: 24 },
    { width: 22 },
    { width: 18 },
    { width: 10 },
    { width: 12 },
    { width: 15 },
    { width: 26 },
    { width: 14 },
    { width: 28 },
    { width: 14 },
    { width: 14 },
    { width: 13 },
    { width: 14 },
    { width: 18 },
    { width: 14 },
    { width: 15 },
  ];

  ws.mergeCells("A1:R1");
  const titleCell = ws.getCell("A1");
  titleCell.value = `${INSTITUTE.name} — Student Fees, Attendance & Exam Eligibility`;
  titleCell.font = { bold: true, size: 13, color: { argb: "FFFFFFFF" } };
  titleCell.fill = { type: "pattern", pattern: "solid", fgColor: { argb: BRAND } };
  titleCell.alignment = { vertical: "middle", horizontal: "center" };
  ws.getRow(1).height = 30;

  ws.mergeCells("A2:R2");
  const subCell = ws.getCell("A2");
  subCell.value = filterSummary;
  subCell.font = { size: 10, italic: true, color: { argb: "FF312E81" } };
  subCell.fill = { type: "pattern", pattern: "solid", fgColor: { argb: SUB_BG } };
  subCell.alignment = { vertical: "middle", horizontal: "center" };
  ws.getRow(2).height = 20;

  const headers = [
    "#",
    "Roll No",
    "Student Name",
    "Father Name",
    "Department",
    "Section",
    "Batch",
    "Phone",
    "Email",
    "Attendance %",
    "Fee Title",
    "Fee Type",
    "Amount (Rs.)",
    "Status",
    "Due Date",
    "Receipt No",
    "Paid Date",
    "Exam Eligible",
  ];
  const hRow = ws.addRow(headers);
  hRow.height = 24;
  hRow.eachCell((c) => {
    c.font = { bold: true, size: 10, color: { argb: "FFFFFFFF" } };
    c.fill = { type: "pattern", pattern: "solid", fgColor: { argb: "FF3730A3" } };
    c.alignment = { horizontal: "center", vertical: "middle" };
    c.border = cellBorder;
  });
  ws.autoFilter = { from: "A3", to: "R3" };

  rows.forEach((f, i) => {
    const attPct = attPctOf(f.student.id);
    const attOk = attPct === null || attPct >= MIN_ATTENDANCE_PCT;
    const eligible = !unpaidStudentIds.has(f.student.id) && attOk;
    const r = ws.addRow([
      i + 1,
      f.student.roll_no,
      f.student.full_name,
      f.student.father_name ?? "—",
      f.student.class.department.name,
      f.student.class.section ?? "—",
      f.student.class.batch.name,
      f.student.phone ?? "—",
      f.student.email ?? "—",
      attPct === null ? "—" : `${attPct}%`,
      f.title,
      f.fee_type.toUpperCase(),
      f.amount,
      f.status.toUpperCase(),
      f.due_date ? fmtDate(f.due_date) : "—",
      f.receipt_no ?? "—",
      f.paid_at ? fmtDate(f.paid_at) : "—",
      eligible ? "ELIGIBLE" : "NOT ALLOWED",
    ]);
    r.height = 20;
    r.eachCell((c, col) => {
      c.border = cellBorder;
      c.alignment = { vertical: "middle", horizontal: col === 1 || col === 6 || col === 10 || col === 12 || col === 14 || col === 18 ? "center" : "left" };
      if (i % 2 === 1) c.fill = { type: "pattern", pattern: "solid", fgColor: { argb: ZEBRA } };
      if (col === 2) c.font = { bold: true };
      if (col === 13) {
        c.numFmt = "#,##0";
        c.alignment = { horizontal: "right", vertical: "middle" };
        c.font = { bold: true };
      }
      // Color-code Attendance %
      if (col === 10 && attPct !== null) {
        c.font = { bold: true, color: { argb: attOk ? "FF047857" : "FFBE123C" } };
        c.fill = { type: "pattern", pattern: "solid", fgColor: { argb: attOk ? "FFECFDF5" : "FFFFF1F2" } };
      }
      // Color-code Fee Status
      if (col === 14) {
        const bg = f.status === "paid" ? "FFD1FAE5" : f.status === "pending" ? "FFFEF3C7" : "FFFFE4E6";
        const fg = f.status === "paid" ? "FF065F46" : f.status === "pending" ? "FF92400E" : "FF9F1239";
        c.font = { bold: true, color: { argb: fg } };
        c.fill = { type: "pattern", pattern: "solid", fgColor: { argb: bg } };
      }
      // Color-code Exam Eligibility
      if (col === 18) {
        c.font = { bold: true, color: { argb: eligible ? "FF065F46" : "FF9F1239" } };
        c.fill = { type: "pattern", pattern: "solid", fgColor: { argb: eligible ? "FFD1FAE5" : "FFFFE4E6" } };
      }
    });
  });

  const buf = await wb.xlsx.writeBuffer();
  const scope = [dept || "all", feeType || "fees", statusTab].filter(Boolean).join("-");
  return new NextResponse(new Uint8Array(buf), {
    headers: {
      "Content-Type": "application/vnd.openxmlformats-officedocument.spreadsheetml.sheet",
      "Content-Disposition": `attachment; filename="ihs-fees-attendance-${scope}-${todayPK()}.xlsx"`,
    },
  });
}
