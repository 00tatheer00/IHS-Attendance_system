import "server-only";
import { readFileSync } from "node:fs";
import { join } from "node:path";
import { jsPDF } from "jspdf";
import { autoTable } from "jspdf-autotable";
import QRCode from "qrcode";
import { INSTITUTE, QR_PREFIX } from "@/config/institute";
import { fmtDate } from "@/lib/format";

export interface RollSlipStudent {
  roll_no: string;
  full_name: string;
  father_name: string | null;
  cnic: string | null;
  department: string;
  section: string | null;
  batch: string;
  qr_token: string;
  attendancePct: number;
  feesCleared?: boolean;
  photoDataUrl?: string | null;
}

export interface RollSlipSubjectRow {
  code: string;
  name: string;
  examDate?: string | null;
  timeLabel?: string | null;
  room?: string | null;
}

export interface RollSlipDocumentInput {
  examTitle: string;
  sessionLabel?: string | null;
  instructions?: string | null;
  issuedDate: string;
  students: {
    student: RollSlipStudent;
    rows: RollSlipSubjectRow[];
  }[];
}

let cachedLogoDataUrl: string | null | undefined;
function getLogoDataUrl() {
  if (cachedLogoDataUrl !== undefined) return cachedLogoDataUrl;
  try {
    const file = readFileSync(join(process.cwd(), "public", "ihs-logo.png"));
    cachedLogoDataUrl = `data:image/png;base64,${file.toString("base64")}`;
  } catch {
    cachedLogoDataUrl = null;
  }
  return cachedLogoDataUrl;
}

const DEFAULT_INSTRUCTIONS = [
  "1. Bring this Roll No Slip and your original IHS Student ID Card to the examination hall.",
  "2. Report to the examination hall at least 15 minutes before the scheduled paper start time.",
  "3. Mobile phones, smartwatches, and unauthorized written material are strictly prohibited.",
  "4. Possession of this slip confirms fee clearance and minimum 75% attendance eligibility.",
];

export async function generateRollSlipsPdf(input: RollSlipDocumentInput): Promise<Uint8Array> {
  const doc = new jsPDF({ orientation: "portrait", unit: "mm", format: "a4" });
  const logo = getLogoDataUrl();

  for (let idx = 0; idx < input.students.length; idx++) {
    if (idx > 0) doc.addPage();
    const { student, rows } = input.students[idx]!;
    const qrDataUrl = await QRCode.toDataURL(`${QR_PREFIX}${student.qr_token}`, { margin: 1, width: 180 });

    // Outer border
    doc.setDrawColor(46, 26, 138);
    doc.setLineWidth(0.6);
    doc.rect(10, 10, 190, 277);

    // Header band
    doc.setFillColor(46, 26, 138);
    doc.rect(10, 10, 190, 28, "F");
    if (logo) {
      doc.setFillColor(255, 255, 255);
      doc.roundedRect(14, 13, 22, 22, 2, 2, "F");
      doc.addImage(logo, "PNG", 15, 14, 20, 20);
    }
    doc.setTextColor(255, 255, 255);
    doc.setFont("helvetica", "bold");
    doc.setFontSize(14);
    doc.text(INSTITUTE.name.toUpperCase(), 108, 19, { align: "center" });
    doc.setFont("helvetica", "normal");
    doc.setFontSize(9);
    doc.text(`Affiliated with ${INSTITUTE.affiliation} · ${INSTITUTE.city}`, 108, 25, { align: "center" });
    doc.setFont("helvetica", "bold");
    doc.setFontSize(11);
    doc.text("EXAMINATION ROLL NUMBER SLIP", 108, 33, { align: "center" });

    // Exam title strip
    doc.setFillColor(240, 242, 255);
    doc.rect(10, 38, 190, 10, "F");
    doc.setTextColor(30, 27, 75);
    doc.setFont("helvetica", "bold");
    doc.setFontSize(10.5);
    const examLine = input.sessionLabel ? `${input.examTitle} (${input.sessionLabel})` : input.examTitle;
    doc.text(examLine, 105, 44.5, { align: "center" });

    // Student details box + Photo + QR
    doc.setDrawColor(215, 220, 235);
    doc.setLineWidth(0.3);
    doc.roundedRect(14, 52, 132, 46, 2, 2);

    const details: [string, string][] = [
      ["Roll Number", student.roll_no],
      ["Student Name", student.full_name],
      ["Father's Name", student.father_name || "—"],
      ["CNIC / B-Form", student.cnic || "—"],
      ["Department", `BS ${student.department}${student.section ? ` (Section ${student.section})` : ""}`],
      ["Batch", student.batch],
    ];
    let y = 59;
    for (const [label, value] of details) {
      doc.setFont("helvetica", "bold");
      doc.setFontSize(8.5);
      doc.setTextColor(100, 116, 139);
      doc.text(`${label}:`, 18, y);
      doc.setFont("helvetica", label === "Roll Number" ? "bold" : "normal");
      doc.setFontSize(label === "Roll Number" ? 10 : 9.5);
      doc.setTextColor(15, 23, 42);
      doc.text(value, 48, y);
      y += 7;
    }

    // Photo & QR on right
    doc.roundedRect(150, 52, 22, 26, 1.5, 1.5);
    if (student.photoDataUrl) {
      try {
        doc.addImage(student.photoDataUrl, "JPEG", 151, 53, 20, 24);
      } catch {
        doc.setFontSize(7);
        doc.setTextColor(148, 163, 184);
        doc.text("PHOTO", 161, 66, { align: "center" });
      }
    } else {
      doc.setFontSize(7);
      doc.setTextColor(148, 163, 184);
      doc.text("PHOTO", 161, 66, { align: "center" });
    }
    doc.addImage(qrDataUrl, "PNG", 174, 52, 22, 22);
    doc.setFontSize(6.5);
    doc.setTextColor(100, 116, 139);
    doc.text("Scan at Hall", 185, 77, { align: "center" });

    // Clearance badge
    const isCleared = student.feesCleared !== false && student.attendancePct >= 75;
    if (isCleared) {
      doc.setFillColor(236, 253, 245);
      doc.setDrawColor(16, 185, 129);
      doc.roundedRect(150, 81, 46, 17, 2, 2, "FD");
      doc.setFont("helvetica", "bold");
      doc.setFontSize(8);
      doc.setTextColor(4, 120, 87);
      doc.text("ELIGIBLE & CLEARED", 173, 87.5, { align: "center" });
    } else {
      doc.setFillColor(254, 242, 242);
      doc.setDrawColor(239, 68, 68);
      doc.roundedRect(150, 81, 46, 17, 2, 2, "FD");
      doc.setFont("helvetica", "bold");
      doc.setFontSize(8);
      doc.setTextColor(185, 28, 28);
      doc.text("ADMIN PROVISIONAL", 173, 87.5, { align: "center" });
    }
    doc.setFont("helvetica", "normal");
    doc.setFontSize(7.5);
    doc.text(`Fees: ${student.feesCleared === false ? "Due" : "Paid"} · Att: ${student.attendancePct}%`, 173, 93.5, { align: "center" });

    // Schedule / Subjects Table
    autoTable(doc, {
      startY: 104,
      margin: { left: 14, right: 14 },
      head: [["#", "Code", "Subject", "Date", "Time", "Room / Hall"]],
      body: rows.length
        ? rows.map((r, i) => [
            String(i + 1),
            r.code,
            r.name,
            r.examDate ? fmtDate(r.examDate) : "TBA",
            r.timeLabel || "TBA",
            r.room || "TBA",
          ])
        : [["—", "—", "No subjects / datesheet items configured yet", "—", "—", "—"]],
      headStyles: { fillColor: [46, 26, 138], textColor: 255, fontSize: 8.5, fontStyle: "bold" },
      bodyStyles: { fontSize: 8.5, textColor: [30, 41, 59] },
      alternateRowStyles: { fillColor: [248, 250, 252] },
      columnStyles: { 0: { cellWidth: 10 }, 1: { cellWidth: 22, fontStyle: "bold" }, 3: { cellWidth: 28 }, 4: { cellWidth: 26 }, 5: { cellWidth: 24 } },
    });

    // Instructions
    const afterTableY = Math.min(((doc as unknown as { lastAutoTable?: { finalY?: number } }).lastAutoTable?.finalY ?? 180) + 10, 225);
    doc.setFont("helvetica", "bold");
    doc.setFontSize(9);
    doc.setTextColor(30, 27, 75);
    doc.text("IMPORTANT INSTRUCTIONS FOR CANDIDATES", 14, afterTableY);
    doc.setFont("helvetica", "normal");
    doc.setFontSize(8);
    doc.setTextColor(71, 85, 105);
    const lines = input.instructions?.trim() ? input.instructions.trim().split(/\r?\n/) : DEFAULT_INSTRUCTIONS;
    let iy = afterTableY + 6;
    for (const line of lines.slice(0, 6)) {
      doc.text(line, 14, iy, { maxWidth: 182 });
      iy += 5.5;
    }

    // Footer signatures
    doc.setDrawColor(148, 163, 184);
    doc.line(18, 268, 72, 268);
    doc.line(138, 268, 192, 268);
    doc.setFont("helvetica", "bold");
    doc.setFontSize(8.5);
    doc.setTextColor(51, 65, 85);
    doc.text("Accounts / Clearance", 45, 273, { align: "center" });
    doc.text("Controller of Examinations", 165, 273, { align: "center" });
    doc.setFont("helvetica", "normal");
    doc.setFontSize(7.5);
    doc.setTextColor(100, 116, 139);
    doc.text(`Issued: ${fmtDate(input.issuedDate)}`, 105, 281, { align: "center" });
  }

  return new Uint8Array(doc.output("arraybuffer"));
}
