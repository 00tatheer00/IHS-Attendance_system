"use client";
import { useRef, useState, useTransition } from "react";
import Link from "next/link";
import {
  AlertCircleIcon,
  CheckCircle2Icon,
  ClockIcon,
  FileDownIcon,
  FileTextIcon,
  Loader2Icon,
  ReceiptIcon,
  ShieldAlertIcon,
  UploadIcon,
} from "lucide-react";
import { toast } from "sonner";
import { Button } from "@/components/ui/button";
import { uploadFeeSlip } from "@/features/fees/actions";
import { fmtDate } from "@/lib/format";
import { MIN_ATTENDANCE_PCT } from "@/config/institute";
import { cn } from "@/lib/utils";

export interface StudentFeeItem {
  id: string;
  title: string;
  fee_type: "semester" | "examination";
  amount: number;
  due_date: string | null;
  status: "unpaid" | "pending" | "paid" | "rejected";
  slip_path: string | null;
  reject_reason: string | null;
  receipt_no: string | null;
}

const MAX_BYTES = 300 * 1024;

/** Compresses any chosen image in-browser so it stays under 300 KB for Supabase Storage. */
async function compressSlipImage(file: File): Promise<File> {
  if (file.size <= MAX_BYTES && /^image\/(jpeg|png|webp)$/.test(file.type)) return file;
  const bitmap = await createImageBitmap(file);
  const scale = Math.min(1, 1000 / Math.max(bitmap.width, bitmap.height));
  const w = Math.max(1, Math.round(bitmap.width * scale));
  const h = Math.max(1, Math.round(bitmap.height * scale));
  const canvas = document.createElement("canvas");
  canvas.width = w;
  canvas.height = h;
  const ctx = canvas.getContext("2d");
  if (!ctx) throw new Error("Could not process image.");
  ctx.drawImage(bitmap, 0, 0, w, h);

  let quality = 0.78;
  let blob: Blob | null = null;
  for (let i = 0; i < 4; i++) {
    blob = await new Promise<Blob | null>((res) => canvas.toBlob(res, "image/jpeg", quality));
    if (blob && blob.size <= MAX_BYTES) break;
    quality -= 0.15;
  }
  if (!blob || blob.size > MAX_BYTES) {
    throw new Error("Image is still larger than 300 KB after compression. Please choose a smaller photo.");
  }
  return new File([blob], "fee-slip.jpg", { type: "image/jpeg" });
}

function FeeRow({ fee }: { fee: StudentFeeItem }) {
  const inputRef = useRef<HTMLInputElement>(null);
  const [busy, start] = useTransition();
  const [compressing, setCompressing] = useState(false);

  async function onPick(e: React.ChangeEvent<HTMLInputElement>) {
    const raw = e.target.files?.[0];
    e.target.value = "";
    if (!raw) return;
    setCompressing(true);
    try {
      const compressed = await compressSlipImage(raw);
      const fd = new FormData();
      fd.append("slip", compressed);
      start(async () => {
        const res = await uploadFeeSlip(fee.id, fd);
        if (res.error) toast.error(res.error);
        else toast.success("Fee slip uploaded — waiting for admin verification.");
      });
    } catch (err) {
      toast.error((err as Error).message || "Could not compress image.");
    } finally {
      setCompressing(false);
    }
  }

  const loading = compressing || busy;
  const canUpload = fee.status !== "paid";

  return (
    <div className="flex flex-col gap-2.5 rounded-2xl border bg-background/90 p-3.5">
      <div className="flex items-start justify-between gap-2">
        <div className="min-w-0">
          <div className="flex items-center gap-2">
            <span className="text-sm font-semibold">{fee.title}</span>
            <span className="rounded-full bg-muted px-2 py-0.5 text-[10px] font-semibold uppercase text-muted-foreground">
              {fee.fee_type}
            </span>
          </div>
          <p className="mt-0.5 text-xs text-muted-foreground">
            Rs. {fee.amount.toLocaleString()}
            {fee.due_date ? ` · Due ${fmtDate(fee.due_date)}` : ""}
            {fee.receipt_no ? ` · Receipt ${fee.receipt_no}` : ""}
          </p>
        </div>
        <span
          className={cn(
            "inline-flex shrink-0 items-center gap-1 rounded-full px-2.5 py-0.5 text-[11px] font-semibold",
            fee.status === "paid"
              ? "bg-emerald-100 text-emerald-800"
              : fee.status === "pending"
                ? "bg-amber-100 text-amber-800"
                : "bg-rose-100 text-rose-800",
          )}
        >
          {fee.status === "paid" ? (
            <><CheckCircle2Icon className="size-3" /> Paid</>
          ) : fee.status === "pending" ? (
            <><ClockIcon className="size-3" /> Verifying</>
          ) : fee.status === "rejected" ? (
            <><AlertCircleIcon className="size-3" /> Rejected</>
          ) : (
            <><AlertCircleIcon className="size-3" /> Unpaid</>
          )}
        </span>
      </div>

      {fee.status === "rejected" && fee.reject_reason && (
        <p className="rounded-xl bg-rose-50 px-3 py-1.5 text-xs text-rose-700">
          Rejected: {fee.reject_reason}
        </p>
      )}

      {canUpload && (
        <div className="flex flex-wrap items-center gap-2">
          <input ref={inputRef} type="file" accept="image/*" className="hidden" onChange={onPick} />
          <Button
            type="button"
            size="sm"
            variant={fee.status === "pending" ? "outline" : "default"}
            disabled={loading}
            onClick={() => inputRef.current?.click()}
            className="h-8 rounded-xl text-xs"
          >
            {loading ? <Loader2Icon className="size-3.5 animate-spin" /> : <UploadIcon className="size-3.5" />}
            {fee.status === "pending" ? "Replace slip photo" : "Upload fee slip"}
          </Button>
          {fee.slip_path && (
            <a
              href={`/api/fees/slip/${fee.id}`}
              target="_blank"
              rel="noreferrer"
              className="inline-flex h-8 items-center gap-1 rounded-xl border px-2.5 text-xs font-medium hover:bg-muted"
            >
              <ReceiptIcon className="size-3.5" /> View uploaded
            </a>
          )}
        </div>
      )}
    </div>
  );
}

export function PortalFeesBanner({
  fees,
  overallPct,
}: {
  fees: StudentFeeItem[];
  overallPct: number | null;
}) {
  const unpaidFees = fees.filter((f) => f.status !== "paid");
  const remainingAmount = unpaidFees.reduce((sum, f) => sum + f.amount, 0);
  const lowAttendance = overallPct !== null && overallPct < MIN_ATTENDANCE_PCT;
  const eligible = unpaidFees.length === 0 && !lowAttendance;

  return (
    <section
      className={cn(
        "rounded-3xl border p-4 shadow-sm",
        unpaidFees.length > 0 || lowAttendance
          ? "border-rose-200 bg-rose-50/80 dark:border-rose-900/50 dark:bg-rose-950/20"
          : "border-emerald-200 bg-emerald-50/80 dark:border-emerald-900/50 dark:bg-emerald-950/20",
      )}
    >
      <div className="flex flex-wrap items-start justify-between gap-3">
        <div className="flex items-start gap-3">
          <span
            className={cn(
              "flex size-10 shrink-0 items-center justify-center rounded-2xl",
              unpaidFees.length > 0 || lowAttendance ? "bg-rose-600 text-white" : "bg-emerald-600 text-white",
            )}
          >
            {unpaidFees.length > 0 || lowAttendance ? <ShieldAlertIcon className="size-5" /> : <CheckCircle2Icon className="size-5" />}
          </span>
          <div>
            <h2 className="text-sm font-bold text-foreground">
              {unpaidFees.length > 0
                ? `Remaining Dues: Rs. ${remainingAmount.toLocaleString()}`
                : lowAttendance
                  ? `Exam Not Allowed — Attendance ${overallPct}% (< ${MIN_ATTENDANCE_PCT}%)`
                  : "Fees Cleared & Eligible for Exam"}
            </h2>
            <p className="mt-0.5 text-xs text-muted-foreground">
              {unpaidFees.length > 0
                ? "Upload your paid fee slip photo (auto-compressed under 300 KB) to unlock your Roll No Slip."
                : lowAttendance
                  ? `Minimum ${MIN_ATTENDANCE_PCT}% attendance is required to sit in the examination.`
                  : fees.length === 0
                    ? "No pending semester or examination dues right now."
                    : "All semester & examination dues are cleared."}
            </p>
          </div>
        </div>

        <div className="flex flex-wrap gap-2">
          {eligible && (
            <a
              href="/api/roll-slips/pdf"
              target="_blank"
              rel="noreferrer"
              className="pressable inline-flex h-9 items-center gap-1.5 rounded-xl bg-emerald-600 px-3.5 text-xs font-semibold text-white shadow-sm hover:bg-emerald-700"
            >
              <FileDownIcon className="size-4" /> Download Roll No Slip
            </a>
          )}
          <Link
            href="/portal/roll-slip"
            className="pressable inline-flex h-9 items-center gap-1.5 rounded-xl border bg-background px-3 text-xs font-semibold hover:bg-muted"
          >
            <FileTextIcon className="size-3.5" /> Roll Slip Details
          </Link>
        </div>
      </div>

      {fees.length > 0 && (
        <div className="mt-3 space-y-2">
          {fees.map((fee) => (
            <FeeRow key={fee.id} fee={fee} />
          ))}
        </div>
      )}
    </section>
  );
}
