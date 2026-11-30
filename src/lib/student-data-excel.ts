import ExcelJS from "exceljs";
import { fmtDate, fmtTime } from "@/lib/format";
import { INSTITUTE } from "@/config/institute";

export interface ExcelStudent {
  roll_no: string;
  full_name: string;
  father_name: string | null;
  gender: string | null;
  cnic: string | null;
  phone: string | null;
  email: string | null;
  info_submitted_at: string | null;
  department: string;
  section: string | null;
  batch: string;
}

export interface ExcelGroup {
  /** Sheet tab + heading, e.g. "Cardiology" or "Cardiology — Section A" */
  title: string;
  students: ExcelStudent[];
}

// Palette
const C = {
  brand: "FF2E1A8A",
  brandSoft: "FFEDE9FE",
  ink: "FF1F2937",
  muted: "FF6B7280",
  line: "FFE5E7EB",
  zebra: "FFF9FAFB",
  okBg: "FFDCFCE7",
  okInk: "FF166534",
  badBg: "FFFEE2E2",
  badInk: "FF991B1B",
  white: "FFFFFFFF",
};
const thin = { style: "thin" as const, color: { argb: C.line } };
const box = { top: thin, left: thin, bottom: thin, right: thin };
const fill = (argb: string) => ({ type: "pattern" as const, pattern: "solid" as const, fgColor: { argb } });

const pct = (done: number, total: number) => (total ? done / total : 0);
const cap = (s: string | null) => (s ? s[0]!.toUpperCase() + s.slice(1) : "");

/** Sheet title block: institute, heading, subtitle, then KPI chips. Returns the next free row number. */
function titleBlock(ws: ExcelJS.Worksheet, width: number, heading: string, subtitle: string, total: number, done: number) {
  ws.mergeCells(1, 1, 1, width);
  const r1 = ws.getCell(1, 1);
  r1.value = INSTITUTE.name.toUpperCase();
  r1.font = { bold: true, size: 9, color: { argb: C.white } };
  r1.fill = fill(C.brand);
  r1.alignment = { vertical: "middle", indent: 1 };
  ws.getRow(1).height = 20;

  ws.mergeCells(2, 1, 2, width);
  const r2 = ws.getCell(2, 1);
  r2.value = heading;
  r2.font = { bold: true, size: 16, color: { argb: C.brand } };
  r2.alignment = { vertical: "middle", indent: 1 };
  ws.getRow(2).height = 30;

  ws.mergeCells(3, 1, 3, width);
  const r3 = ws.getCell(3, 1);
  r3.value = subtitle;
  r3.font = { size: 10, color: { argb: C.muted } };
  r3.alignment = { vertical: "middle", indent: 1 };
  ws.getRow(3).height = 18;

  // KPI chips on row 5: label/value pairs
  const kpis: [string, string | number, string, string][] = [
    ["Students", total, C.brandSoft, C.brand],
    ["Submitted", done, C.okBg, C.okInk],
    ["Pending", total - done, C.badBg, C.badInk],
    ["Completed", `${Math.round(pct(done, total) * 100)}%`, C.brandSoft, C.brand],
  ];
  let col = 1;
  const span = Math.max(1, Math.floor(width / kpis.length));
  for (const [label, value, bg, ink] of kpis) {
    const end = Math.min(col + span - 1, width);
    ws.mergeCells(5, col, 5, end);
    ws.mergeCells(6, col, 6, end);
    const l = ws.getCell(5, col);
    l.value = label.toUpperCase();
    l.font = { bold: true, size: 8, color: { argb: ink } };
    l.fill = fill(bg);
    l.alignment = { horizontal: "center", vertical: "bottom" };
    const v = ws.getCell(6, col);
    v.value = value;
    v.font = { bold: true, size: 15, color: { argb: ink } };
    v.fill = fill(bg);
    v.alignment = { horizontal: "center", vertical: "middle" };
    col = end + 1;
  }
  ws.getRow(5).height = 16;
  ws.getRow(6).height = 26;
  return 8;
}

function headerRow(ws: ExcelJS.Worksheet, rowNo: number, labels: string[]) {
  const row = ws.getRow(rowNo);
  labels.forEach((t, i) => {
    const c = row.getCell(i + 1);
    c.value = t;
    c.font = { bold: true, size: 10, color: { argb: C.white } };
    c.fill = fill(C.brand);
    c.alignment = { vertical: "middle", horizontal: i === 0 ? "center" : "left", wrapText: true, indent: i === 0 ? 0 : 1 };
    c.border = box;
  });
  row.height = 26;
}

function printSetup(ws: ExcelJS.Worksheet, headerRowNo: number) {
  ws.pageSetup = {
    paperSize: 9, // A4
    orientation: "landscape",
    fitToPage: true,
    fitToWidth: 1,
    fitToHeight: 0,
    margins: { left: 0.4, right: 0.4, top: 0.5, bottom: 0.6, header: 0.2, footer: 0.3 },
    printTitlesRow: `${headerRowNo}:${headerRowNo}`,
  };
  ws.headerFooter = { oddFooter: `&L&8${INSTITUTE.shortName} — Student data&R&8Page &P of &N` };
}

function studentSheet(wb: ExcelJS.Workbook, name: string, g: ExcelGroup, downloaded: string) {
  const showSection = g.students.some((s) => s.section);
  const cols: { key: string; label: string; width: number; center?: boolean }[] = [
    { key: "n", label: "#", width: 5, center: true },
    { key: "roll", label: "Roll No", width: 15 },
    { key: "name", label: "Student Name", width: 26 },
    { key: "father", label: "Father Name", width: 24 },
    { key: "gender", label: "Gender", width: 9, center: true },
    ...(showSection ? [{ key: "section", label: "Section", width: 9, center: true }] : []),
    { key: "cnic", label: "CNIC / B-Form", width: 17 },
    { key: "phone", label: "Mobile", width: 14 },
    { key: "email", label: "Email", width: 32 },
    { key: "status", label: "Form", width: 12, center: true },
    { key: "when", label: "Submitted On", width: 20 },
  ];
  const ws = wb.addWorksheet(name, { properties: { tabColor: { argb: C.brand } } });
  ws.columns = cols.map((c) => ({ key: c.key, width: c.width }));
  ws.views = [{ showGridLines: false }];

  const done = g.students.filter((s) => s.info_submitted_at).length;
  const first = g.students[0];
  const subtitle = `${first ? `${first.batch} · ` : ""}Downloaded ${downloaded}`;
  const top = titleBlock(ws, cols.length, g.title, subtitle, g.students.length, done);
  headerRow(ws, top, cols.map((c) => c.label));

  g.students.forEach((s, i) => {
    const row = ws.getRow(top + 1 + i);
    const values: Record<string, ExcelJS.CellValue> = {
      n: i + 1,
      roll: s.roll_no,
      name: s.full_name,
      father: s.father_name ?? "",
      gender: cap(s.gender),
      section: s.section ?? "",
      cnic: s.cnic ?? "",
      phone: s.phone ?? "",
      email: s.email ? { text: s.email, hyperlink: `mailto:${s.email}` } : "",
      status: s.info_submitted_at ? "✓ Submitted" : "Pending",
      when: s.info_submitted_at ? `${fmtDate(s.info_submitted_at)}, ${fmtTime(s.info_submitted_at)}` : "",
    };
    cols.forEach((c, j) => {
      const cell = row.getCell(j + 1);
      cell.value = values[c.key] ?? "";
      cell.border = box;
      cell.alignment = { vertical: "middle", horizontal: c.center ? "center" : "left", indent: c.center ? 0 : 1 };
      cell.font = { size: 10, color: { argb: C.ink } };
      if (i % 2 === 1) cell.fill = fill(C.zebra);
    });
    row.getCell(cols.findIndex((c) => c.key === "roll") + 1).font = { size: 10, bold: true, name: "Consolas", color: { argb: C.ink } };
    row.getCell(cols.findIndex((c) => c.key === "name") + 1).font = { size: 10, bold: true, color: { argb: C.ink } };
    const emailCell = row.getCell(cols.findIndex((c) => c.key === "email") + 1);
    if (s.email) emailCell.font = { size: 10, color: { argb: "FF1D4ED8" }, underline: true };
    const st = row.getCell(cols.findIndex((c) => c.key === "status") + 1);
    st.fill = fill(s.info_submitted_at ? C.okBg : C.badBg);
    st.font = { size: 10, bold: true, color: { argb: s.info_submitted_at ? C.okInk : C.badInk } };
    row.getCell(cols.findIndex((c) => c.key === "when") + 1).font = { size: 9, color: { argb: C.muted } };
    row.height = 20;
  });

  if (!g.students.length) {
    ws.mergeCells(top + 1, 1, top + 1, cols.length);
    ws.getCell(top + 1, 1).value = "No students";
  }

  ws.views = [{ state: "frozen", ySplit: top, showGridLines: false }];
  ws.autoFilter = { from: { row: top, column: 1 }, to: { row: top, column: cols.length } };
  printSetup(ws, top);
}

function summarySheet(wb: ExcelJS.Workbook, heading: string, groups: ExcelGroup[], downloaded: string) {
  // One line per department/section
  const lines = new Map<string, { label: string; total: number; done: number }>();
  for (const g of groups) {
    for (const s of g.students) {
      const label = `${s.department}${s.section ? ` — Section ${s.section}` : ""}`;
      const e = lines.get(label) ?? { label, total: 0, done: 0 };
      e.total++;
      if (s.info_submitted_at) e.done++;
      lines.set(label, e);
    }
  }
  const rows = [...lines.values()].sort((a, b) => a.label.localeCompare(b.label));
  const total = rows.reduce((a, r) => a + r.total, 0);
  const done = rows.reduce((a, r) => a + r.done, 0);

  const ws = wb.addWorksheet("Summary", { properties: { tabColor: { argb: "FF16A34A" } } });
  ws.columns = [{ width: 36 }, { width: 13 }, { width: 13 }, { width: 13 }, { width: 16 }];
  const top = titleBlock(ws, 5, heading, `Form completion by class · Downloaded ${downloaded}`, total, done);
  headerRow(ws, top, ["Department / Section", "Students", "Submitted", "Pending", "Completed"]);

  rows.forEach((r, i) => {
    const row = ws.getRow(top + 1 + i);
    [r.label, r.total, r.done, r.total - r.done, pct(r.done, r.total)].forEach((v, j) => {
      const c = row.getCell(j + 1);
      c.value = v;
      c.border = box;
      c.font = { size: 10, bold: j === 0, color: { argb: j === 3 && r.total - r.done ? C.badInk : C.ink } };
      c.alignment = { vertical: "middle", horizontal: j === 0 ? "left" : "center", indent: j === 0 ? 1 : 0 };
      if (i % 2 === 1) c.fill = fill(C.zebra);
    });
    row.getCell(5).numFmt = "0%";
    row.height = 20;
  });

  const tr = ws.getRow(top + 1 + rows.length);
  ["Total", total, done, total - done, pct(done, total)].forEach((v, j) => {
    const c = tr.getCell(j + 1);
    c.value = v;
    c.font = { bold: true, size: 11, color: { argb: C.white } };
    c.fill = fill(C.brand);
    c.border = box;
    c.alignment = { vertical: "middle", horizontal: j === 0 ? "left" : "center", indent: j === 0 ? 1 : 0 };
  });
  tr.getCell(5).numFmt = "0%";
  tr.height = 24;

  if (rows.length) {
    ws.addConditionalFormatting({
      ref: `E${top + 1}:E${top + rows.length}`,
      rules: [{ type: "dataBar", priority: 1, cfvo: [{ type: "num", value: 0 }, { type: "num", value: 1 }], color: { argb: "FF86EFAC" } } as ExcelJS.DataBarRuleType],
    });
  }
  ws.views = [{ state: "frozen", ySplit: top, showGridLines: false }];
  printSetup(ws, top);
}

/**
 * Designed student-data workbook. With several groups (or `withSummary`)
 * a Summary sheet comes first, then one sheet per group.
 */
export async function buildStudentWorkbook(opts: { heading: string; groups: ExcelGroup[]; withSummary: boolean; now?: Date }) {
  const wb = new ExcelJS.Workbook();
  wb.creator = `${INSTITUTE.shortName} Attendance`;
  wb.created = opts.now ?? new Date();
  const downloaded = `${fmtDate(wb.created)}, ${fmtTime(wb.created)}`;

  if (opts.withSummary) summarySheet(wb, opts.heading, opts.groups, downloaded);
  const used = new Set(["Summary"]);
  for (const g of opts.groups) {
    const base = g.title.replace(/[\\/?*[\]:]/g, " ").replace(/\s+/g, " ").trim().slice(0, 31) || "Students";
    let name = base;
    for (let i = 2; used.has(name); i++) name = `${base.slice(0, 27)} (${i})`;
    used.add(name);
    studentSheet(wb, name, g, downloaded);
  }
  return wb.xlsx.writeBuffer();
}
